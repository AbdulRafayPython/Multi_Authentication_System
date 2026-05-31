const speakeasy = require('speakeasy');
const config = require('../config');

// Per-user secret generated at registration (base32-encoded).
function generateSecret() {
  return speakeasy.generateSecret({ length: 20 }).base32;
}

// Generate a TOTP code from a secret using the current time window.
function generateOTP(secret) {
  return speakeasy.totp({
    secret,
    encoding: 'base32',
    step: config.otp.step,
    digits: config.otp.digits,
    algorithm: 'sha1',
  });
}

// Verify a token within ±OTP_WINDOW steps (allows minor clock drift).
function verifyOTP(secret, token) {
  if (!secret || !token) return false;
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token: String(token).trim(),
    step: config.otp.step,
    digits: config.otp.digits,
    window: config.otp.window,
    algorithm: 'sha1',
  });
}

module.exports = { generateSecret, generateOTP, verifyOTP };
