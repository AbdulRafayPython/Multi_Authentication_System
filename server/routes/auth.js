const express = require('express');
const db = require('../database');
const config = require('../config');

const { hashPassword, comparePassword } = require('../utils/hash');
const { validatePin, comparePin } = require('../utils/pin');
const { generateSecret, generateOTP, verifyOTP } = require('../utils/otp');
const { verifyAppToken } = require('../utils/totpApp');
const { sendOTP, sendVerificationLink, sendNewDeviceAlert,
        sendRecoveryUsedAlert } = require('../utils/email');
const { signToken, signTempToken, verifyToken } = require('../utils/jwt');
const { pwnedCount } = require('../utils/hibp');
const turnstile = require('../utils/turnstile');
const emailTokens = require('../utils/emailTokens');
const devices = require('../utils/devices');
const recovery = require('../utils/recoveryCodes');

const { loginLimiter, otpLimiter, registerLimiter } = require('../middleware/rateLimiter');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------
function clientInfo(req) {
  return {
    ip: req.ip || req.headers['x-forwarded-for'] || 'unknown',
    ua: req.headers['user-agent'] || '',
  };
}

function recordLogin(userId, req, success) {
  const { ip, ua } = clientInfo(req);
  db.prepare(
    'INSERT INTO login_events (user_id, ip, user_agent, success) VALUES (?, ?, ?, ?)'
  ).run(userId, ip, ua, success ? 1 : 0);
}

function isNewDevice(userId, req) {
  const { ip, ua } = clientInfo(req);
  const row = db
    .prepare(
      `SELECT 1 FROM login_events
        WHERE user_id = ? AND success = 1 AND ip = ? AND user_agent = ?
        LIMIT 1`
    )
    .get(userId, ip, ua);
  return !row;
}

function bumpFailure(userId) {
  const row = db
    .prepare('SELECT failed_attempts FROM users WHERE id = ?')
    .get(userId);
  const next = (row?.failed_attempts || 0) + 1;
  if (next >= config.lockout.maxAttempts) {
    const until = new Date(Date.now() + config.lockout.durationMinutes * 60 * 1000).toISOString();
    db.prepare(
      'UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?'
    ).run(next, until, userId);
  } else {
    db.prepare('UPDATE users SET failed_attempts = ? WHERE id = ?').run(next, userId);
  }
}
function clearFailures(userId) {
  db.prepare(
    'UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?'
  ).run(userId);
}
function lockoutRemainingMs(user) {
  if (!user.locked_until) return 0;
  return Math.max(0, new Date(user.locked_until).getTime() - Date.now());
}

function maskEmail(email) {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const shown = local.slice(0, 2);
  return `${shown}${'*'.repeat(Math.max(1, local.length - 2))}@${domain}`;
}

// Issue final session, set cookies, fire new-device alert.
async function finalizeLogin(req, res, user, { rememberDevice }) {
  const sessionToken = signToken({ userId: user.id, email: user.email });
  res.cookie('session', sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 60 * 60 * 1000,
  });

  const { ip, ua } = clientInfo(req);
  const deviceLabel = devices.describeAgent(ua);
  const newDevice = isNewDevice(user.id, req);

  recordLogin(user.id, req, true);
  clearFailures(user.id);

  let trusted = null;
  if (rememberDevice) {
    const t = devices.rememberDevice(user.id, deviceLabel, ip);
    res.cookie('mas_device', t.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: t.days * 24 * 60 * 60 * 1000,
    });
    trusted = { days: t.days };
  }

  // Alert on new device (fire-and-forget)
  if (newDevice) {
    sendNewDeviceAlert(user.email, {
      ip,
      device: deviceLabel,
      when: new Date().toUTCString(),
    }).catch((e) => console.warn('[alert] new-device email failed:', e.message));
  }

  return {
    token: sessionToken,
    user: { id: user.id, name: user.name, email: user.email },
    trusted,
  };
}

// ============================================================================
// POST /register
// ============================================================================
router.post('/register', registerLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Invalid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    // HIBP check (k-anonymity)
    if (config.security.rejectPwnedPasswords) {
      const count = await pwnedCount(password);
      if (count !== null && count >= config.security.pwnedThreshold) {
        return res.status(400).json({
          error: `This password has appeared in ${count.toLocaleString()} known data breaches. Please choose another.`,
        });
      }
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }

    const passwordHash = await hashPassword(password);
    const otpSecret = generateSecret();

    const info = db.prepare(
      'INSERT INTO users (name, email, password_hash, otp_secret) VALUES (?, ?, ?, ?)'
    ).run(name.trim(), normalizedEmail, passwordHash, otpSecret);

    // Email verification token (60 min TTL)
    if (config.security.requireEmailVerification) {
      const token = emailTokens.issue(info.lastInsertRowid, 'verify', 60);
      sendVerificationLink(normalizedEmail, token).catch((e) =>
        console.warn('[register] verify email failed:', e.message)
      );
    }

    return res.status(201).json({
      message: config.security.requireEmailVerification
        ? 'Account created. Check your email to confirm your address.'
        : 'Account created successfully.',
      userId: info.lastInsertRowid,
      verificationRequired: config.security.requireEmailVerification,
    });
  } catch (err) {
    console.error('[register]', err);
    return res.status(500).json({ error: 'Registration failed.' });
  }
});

// ============================================================================
// POST /verify-email — confirm address from emailed link
// ============================================================================
router.post('/verify-email', async (req, res) => {
  try {
    const { token } = req.body || {};
    if (!token) return res.status(400).json({ error: 'Token required.' });

    const userId = emailTokens.consume(token, 'verify');
    if (!userId) return res.status(400).json({ error: 'Invalid or expired link.' });

    db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(userId);
    return res.json({ message: 'Email verified.' });
  } catch (err) {
    console.error('[verify-email]', err);
    return res.status(500).json({ error: 'Verification failed.' });
  }
});

// ============================================================================
// POST /resend-verification — for users who missed the original
// ============================================================================
router.post('/resend-verification', registerLimiter, async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: 'Email required.' });
    const user = db
      .prepare('SELECT id, email, email_verified FROM users WHERE email = ?')
      .get(email.toLowerCase().trim());

    // Always return success to avoid email enumeration
    if (user && !user.email_verified) {
      const token = emailTokens.issue(user.id, 'verify', 60);
      sendVerificationLink(user.email, token).catch(() => {});
    }
    return res.json({ message: 'If the address is registered, a verification email was sent.' });
  } catch (err) {
    console.error('[resend-verification]', err);
    return res.status(500).json({ error: 'Could not send verification email.' });
  }
});

// ============================================================================
// POST /login — factor 1: password (with optional CAPTCHA, lockout, trusted device)
// ============================================================================
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password, captchaToken } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    // CAPTCHA (skipped if not configured)
    const cap = await turnstile.verify(captchaToken, clientInfo(req).ip);
    if (!cap.ok) {
      return res.status(400).json({ error: 'CAPTCHA verification failed. Please try again.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = db
      .prepare(
        `SELECT id, name, email, password_hash, otp_secret, otp_method,
                pin_hash, email_verified, failed_attempts, locked_until
           FROM users WHERE email = ?`
      )
      .get(normalizedEmail);

    // Constant-ish path against timing
    const dummyHash =
      '$2b$12$abcdefghijklmnopqrstuv.dummyhashfordefenseagainsttimingxxxxxxx';
    const valid = user
      ? await comparePassword(password, user.password_hash || dummyHash)
      : (await comparePassword(password, dummyHash), false);

    if (!user || !user.password_hash || !valid) {
      if (user) {
        bumpFailure(user.id);
        recordLogin(user.id, req, false);
      }
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Lockout check
    const lockMs = lockoutRemainingMs(user);
    if (lockMs > 0) {
      return res.status(423).json({
        error: `Account temporarily locked. Try again in ${Math.ceil(lockMs / 60000)} minute(s).`,
      });
    }

    // Email verification gate
    if (config.security.requireEmailVerification && !user.email_verified) {
      return res.status(403).json({
        error: 'Please verify your email address before signing in.',
        needsVerification: true,
      });
    }

    // ---- Trusted device shortcut: skip TOTP step ----
    const deviceCookie = req.cookies?.mas_device;
    if (deviceCookie && devices.isTrusted(user.id, deviceCookie)) {
      // Still need PIN if one is set
      if (user.pin_hash) {
        const pinToken = signTempToken({
          userId: user.id,
          email: user.email,
          factorsCompleted: ['password', 'totp-skipped-trusted-device'],
        });
        return res.json({
          message: 'Trusted device — enter your PIN.',
          tempToken: pinToken,
          nextStep: 'pin',
          maskedEmail: maskEmail(user.email),
          trustedDevice: true,
        });
      }
      // No PIN configured → finalize immediately
      const result = await finalizeLogin(req, res, user, { rememberDevice: false });
      return res.json({ message: 'Authenticated via trusted device.', ...result });
    }

    // ---- Normal path: dispatch OTP via configured method ----
    const otp = generateOTP(user.otp_secret);
    if (user.otp_method === 'email') {
      try { await sendOTP(user.email, otp); }
      catch (e) { console.error('[login] OTP email failed (continuing):', e.message); }
    } else {
      // 'app' — user has authenticator app; we don't send anything
      console.log(`[login] User ${user.email} using app TOTP — no email sent.`);
    }

    const tempToken = signTempToken({
      userId: user.id,
      email: user.email,
      factorsCompleted: ['password'],
    });

    return res.json({
      message: user.otp_method === 'email'
        ? 'OTP sent to your email.'
        : 'Open your authenticator app for the code.',
      tempToken,
      nextStep: 'otp',
      otpMethod: user.otp_method,
      maskedEmail: maskEmail(user.email),
      expiresInSeconds: 30,
      pinRequired: !!user.pin_hash,
    });
  } catch (err) {
    console.error('[login]', err);
    return res.status(500).json({ error: 'Login failed.' });
  }
});

// ============================================================================
// POST /verify-otp — factor 2: TOTP (from email or authenticator app)
// ============================================================================
router.post('/verify-otp', otpLimiter, async (req, res) => {
  try {
    const { tempToken, otp, rememberDevice: remember } = req.body || {};
    if (!tempToken || !otp) {
      return res.status(400).json({ error: 'tempToken and otp are required.' });
    }

    let payload;
    try { payload = verifyToken(tempToken); }
    catch { return res.status(401).json({ error: 'Temporary token expired. Please log in again.' }); }
    if (payload.stage !== 'otp-pending') {
      return res.status(400).json({ error: 'Invalid token stage.' });
    }

    const user = db
      .prepare(
        `SELECT id, name, email, otp_secret, otp_method, pin_hash
           FROM users WHERE id = ?`
      )
      .get(payload.userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    // Verify code against the same secret regardless of delivery method
    const ok = user.otp_method === 'app'
      ? verifyAppToken(user.otp_secret, otp)
      : verifyOTP(user.otp_secret, otp);

    if (!ok) {
      bumpFailure(user.id);
      return res.status(401).json({ error: 'Invalid or expired OTP.' });
    }

    // If a PIN is set, return a new temp token for the PIN step.
    if (user.pin_hash) {
      const pinToken = signTempToken({
        userId: user.id,
        email: user.email,
        factorsCompleted: [...(payload.factorsCompleted || ['password']), 'totp'],
        rememberDeviceRequested: !!remember,
      });
      return res.json({
        message: 'OTP verified — enter your PIN.',
        tempToken: pinToken,
        nextStep: 'pin',
      });
    }

    // No PIN — finalize
    const result = await finalizeLogin(req, res, user, { rememberDevice: !!remember });
    return res.json({ message: 'Authentication successful.', ...result });
  } catch (err) {
    console.error('[verify-otp]', err);
    return res.status(500).json({ error: 'OTP verification failed.' });
  }
});

// ============================================================================
// POST /verify-pin — factor 3: knowledge factor #2
// ============================================================================
router.post('/verify-pin', otpLimiter, async (req, res) => {
  try {
    const { tempToken, pin, rememberDevice: remember } = req.body || {};
    if (!tempToken || !pin) {
      return res.status(400).json({ error: 'tempToken and pin are required.' });
    }

    let payload;
    try { payload = verifyToken(tempToken); }
    catch { return res.status(401).json({ error: 'Temporary token expired. Please log in again.' }); }
    if (payload.stage !== 'otp-pending') {
      return res.status(400).json({ error: 'Invalid token stage.' });
    }

    const user = db
      .prepare('SELECT id, name, email, pin_hash FROM users WHERE id = ?')
      .get(payload.userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (!user.pin_hash) return res.status(400).json({ error: 'PIN is not configured for this account.' });

    const ok = await comparePin(pin, user.pin_hash);
    if (!ok) {
      bumpFailure(user.id);
      return res.status(401).json({ error: 'Incorrect PIN.' });
    }

    const rememberFlag =
      typeof remember === 'boolean' ? remember : !!payload.rememberDeviceRequested;

    const result = await finalizeLogin(req, res, user, { rememberDevice: rememberFlag });
    return res.json({ message: 'Authentication successful.', ...result });
  } catch (err) {
    console.error('[verify-pin]', err);
    return res.status(500).json({ error: 'PIN verification failed.' });
  }
});

// ============================================================================
// POST /verify-recovery — bypass OTP+PIN using a backup code
// ============================================================================
router.post('/verify-recovery', otpLimiter, async (req, res) => {
  try {
    const { tempToken, code } = req.body || {};
    if (!tempToken || !code) {
      return res.status(400).json({ error: 'tempToken and code are required.' });
    }

    let payload;
    try { payload = verifyToken(tempToken); }
    catch { return res.status(401).json({ error: 'Temporary token expired. Please log in again.' }); }
    if (payload.stage !== 'otp-pending') {
      return res.status(400).json({ error: 'Invalid token stage.' });
    }

    const user = db
      .prepare('SELECT id, name, email FROM users WHERE id = ?')
      .get(payload.userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const used = recovery.consumeCode(user.id, code);
    if (!used) {
      bumpFailure(user.id);
      return res.status(401).json({ error: 'Invalid or already-used recovery code.' });
    }

    // Recovery bypasses both OTP and PIN — finalize and alert
    const result = await finalizeLogin(req, res, user, { rememberDevice: false });
    sendRecoveryUsedAlert(user.email, recovery.remainingCount(user.id))
      .catch((e) => console.warn('[recovery] alert failed:', e.message));

    return res.json({
      message: 'Recovery code accepted — signed in.',
      recoveryRemaining: recovery.remainingCount(user.id),
      ...result,
    });
  } catch (err) {
    console.error('[verify-recovery]', err);
    return res.status(500).json({ error: 'Recovery code verification failed.' });
  }
});

// ============================================================================
// POST /resend-otp — only meaningful for email-delivered OTP
// ============================================================================
router.post('/resend-otp', otpLimiter, async (req, res) => {
  try {
    const { tempToken } = req.body || {};
    if (!tempToken) return res.status(400).json({ error: 'tempToken required.' });

    let payload;
    try { payload = verifyToken(tempToken); }
    catch { return res.status(401).json({ error: 'Temporary token expired. Please log in again.' }); }
    if (payload.stage !== 'otp-pending') {
      return res.status(400).json({ error: 'Invalid token stage.' });
    }

    const user = db
      .prepare('SELECT id, email, otp_secret, otp_method FROM users WHERE id = ?')
      .get(payload.userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    if (user.otp_method !== 'email') {
      return res.status(400).json({ error: 'This account uses an authenticator app — open it for the current code.' });
    }

    const otp = generateOTP(user.otp_secret);
    try { await sendOTP(user.email, otp); }
    catch (e) { console.error('[resend-otp] failed (continuing):', e.message); }

    return res.json({ message: 'OTP resent.' });
  } catch (err) {
    console.error('[resend-otp]', err);
    return res.status(500).json({ error: 'Failed to resend OTP.' });
  }
});

// ============================================================================
// POST /logout
// ============================================================================
router.post('/logout', (req, res) => {
  res.clearCookie('session');
  // Note: keep mas_device cookie — that's the whole point of "remember this device"
  return res.json({ message: 'Logged out.' });
});

// ============================================================================
// GET /me
// ============================================================================
router.get('/me', authMiddleware, (req, res) => {
  const user = db
    .prepare(
      `SELECT id, name, email, email_verified, otp_method,
              (pin_hash IS NOT NULL) AS has_pin,
              (google_id IS NOT NULL) AS linked_google,
              created_at
         FROM users WHERE id = ?`
    )
    .get(req.user.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  user.has_pin = !!user.has_pin;
  user.linked_google = !!user.linked_google;
  user.email_verified = !!user.email_verified;
  user.recoveryRemaining = recovery.remainingCount(user.id);
  return res.json({ user });
});

// ============================================================================
// GET /turnstile-config — public site key for the frontend
// ============================================================================
router.get('/turnstile-config', (req, res) => {
  res.json({ siteKey: config.turnstile.siteKey || null });
});

module.exports = router;
