require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  appUrl: process.env.APP_URL || `http://localhost:${parseInt(process.env.PORT, 10) || 3000}`,

  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me',
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
    tempExpiresIn: process.env.TEMP_TOKEN_EXPIRES_IN || '5m',
  },

  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'MAS Security <no-reply@example.com>',
  },

  otp: {
    step: parseInt(process.env.OTP_STEP, 10) || 30,
    digits: parseInt(process.env.OTP_DIGITS, 10) || 6,
    window: parseInt(process.env.OTP_WINDOW, 10) || 1,
  },

  bcrypt: {
    rounds: parseInt(process.env.BCRYPT_ROUNDS, 10) || 12,
  },

  lockout: {
    maxAttempts: parseInt(process.env.LOCKOUT_MAX_ATTEMPTS, 10) || 5,
    durationMinutes: parseInt(process.env.LOCKOUT_DURATION_MIN, 10) || 15,
  },

  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI ||
      `http://localhost:${parseInt(process.env.PORT, 10) || 3000}/api/auth/google/callback`,
  },

  turnstile: {
    siteKey: process.env.TURNSTILE_SITE_KEY || '',
    secret: process.env.TURNSTILE_SECRET || '',
  },

  security: {
    requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION !== 'false',
    rejectPwnedPasswords: process.env.REJECT_PWNED_PASSWORDS !== 'false',
    pwnedThreshold: parseInt(process.env.PWNED_THRESHOLD, 10) || 1,
  },
};

if (config.jwt.secret === 'dev-only-insecure-secret-change-me') {
  console.warn('[config] WARNING: JWT_SECRET not set — using insecure dev default.');
}

module.exports = config;
