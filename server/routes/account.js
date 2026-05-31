// Protected routes for managing security factors after sign-in.
const express = require('express');
const db = require('../database');

const authMiddleware = require('../middleware/authMiddleware');
const { validatePin, hashPin, comparePin } = require('../utils/pin');
const { comparePassword } = require('../utils/hash');
const { generateAppSecret, otpauthToDataUrl, verifyAppToken } = require('../utils/totpApp');
const recovery = require('../utils/recoveryCodes');
const devices = require('../utils/devices');

const router = express.Router();

// ----------------------------------------------------------------------------
// PIN setup / change
// ----------------------------------------------------------------------------
router.post('/pin', authMiddleware, async (req, res) => {
  const { pin, currentPin } = req.body || {};
  const err = validatePin(pin);
  if (err) return res.status(400).json({ error: err });

  const user = db
    .prepare('SELECT id, pin_hash FROM users WHERE id = ?')
    .get(req.user.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  // If a PIN already exists, require the current one to change it.
  if (user.pin_hash) {
    if (!currentPin) return res.status(400).json({ error: 'Current PIN required.' });
    const ok = await comparePin(currentPin, user.pin_hash);
    if (!ok) return res.status(401).json({ error: 'Current PIN is incorrect.' });
  }

  const hash = await hashPin(pin);
  db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(hash, user.id);
  return res.json({ message: 'PIN set successfully.' });
});

router.delete('/pin', authMiddleware, async (req, res) => {
  const { currentPin, password } = req.body || {};
  const user = db
    .prepare('SELECT id, pin_hash, password_hash FROM users WHERE id = ?')
    .get(req.user.userId);
  if (!user || !user.pin_hash) return res.status(400).json({ error: 'No PIN configured.' });

  // Require EITHER the current PIN OR the account password to remove
  let authorized = false;
  if (currentPin && (await comparePin(currentPin, user.pin_hash))) authorized = true;
  else if (password && user.password_hash && (await comparePassword(password, user.password_hash)))
    authorized = true;

  if (!authorized) return res.status(401).json({ error: 'Authorization failed.' });

  db.prepare('UPDATE users SET pin_hash = NULL WHERE id = ?').run(user.id);
  return res.json({ message: 'PIN removed.' });
});

// ----------------------------------------------------------------------------
// Authenticator-app TOTP — enroll, confirm, disable
// ----------------------------------------------------------------------------
// Step 1: server generates a fresh candidate secret (NOT yet stored as primary)
// and returns the otpauth URL + QR data URL for the user to scan.
router.post('/totp-app/setup', authMiddleware, async (req, res) => {
  const user = db.prepare('SELECT email FROM users WHERE id = ?').get(req.user.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const { base32, otpauthUrl } = generateAppSecret(user.email);
  const qrDataUrl = await otpauthToDataUrl(otpauthUrl);

  // Stash candidate in a short-lived header by returning it to the client;
  // the client must echo it back on /confirm. This avoids needing a separate table.
  return res.json({
    secret: base32,
    otpauthUrl,
    qrDataUrl,
    issuer: 'MAS',
  });
});

// Step 2: user scans, types a code from the app, server verifies + persists.
router.post('/totp-app/confirm', authMiddleware, async (req, res) => {
  const { secret, token } = req.body || {};
  if (!secret || !token) return res.status(400).json({ error: 'secret and token required.' });

  if (!verifyAppToken(secret, token)) {
    return res.status(401).json({ error: 'Code does not match. Try again — clocks may need a moment.' });
  }

  db.prepare("UPDATE users SET otp_secret = ?, otp_method = 'app' WHERE id = ?")
    .run(secret, req.user.userId);

  return res.json({ message: 'Authenticator app linked. App-generated codes will be required from now on.' });
});

// Disable app TOTP — falls back to email OTP.
router.post('/totp-app/disable', authMiddleware, async (req, res) => {
  const { generateSecret } = require('../utils/otp');
  // Rotate the secret on disable so old QR codes stop working.
  const fresh = generateSecret();
  db.prepare("UPDATE users SET otp_method = 'email', otp_secret = ? WHERE id = ?")
    .run(fresh, req.user.userId);
  return res.json({ message: 'Authenticator app disabled. Email OTP re-enabled.' });
});

// ----------------------------------------------------------------------------
// Recovery codes — generate / regenerate / view remaining
// ----------------------------------------------------------------------------
router.post('/recovery-codes/generate', authMiddleware, (req, res) => {
  const codes = recovery.generateAndStore(req.user.userId);
  return res.json({
    message: 'New recovery codes generated. Store them somewhere safe — they will not be shown again.',
    codes,
  });
});

router.get('/recovery-codes/status', authMiddleware, (req, res) => {
  return res.json({ remaining: recovery.remainingCount(req.user.userId) });
});

// ----------------------------------------------------------------------------
// Trusted devices — list / revoke
// ----------------------------------------------------------------------------
router.get('/devices', authMiddleware, (req, res) => {
  return res.json({ devices: devices.listDevices(req.user.userId) });
});

router.delete('/devices/:id', authMiddleware, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Bad id.' });
  const ok = devices.revokeDevice(req.user.userId, id);
  if (!ok) return res.status(404).json({ error: 'Device not found.' });
  return res.json({ message: 'Device revoked.' });
});

// ----------------------------------------------------------------------------
// Recent login events — for the dashboard "recent activity" panel
// ----------------------------------------------------------------------------
router.get('/activity', authMiddleware, (req, res) => {
  const rows = db
    .prepare(
      `SELECT ip, user_agent, success, created_at FROM login_events
        WHERE user_id = ? ORDER BY id DESC LIMIT 10`
    )
    .all(req.user.userId);
  return res.json({
    events: rows.map((r) => ({
      ip: r.ip,
      device: devices.describeAgent(r.user_agent),
      success: !!r.success,
      at: r.created_at,
    })),
  });
});

module.exports = router;
