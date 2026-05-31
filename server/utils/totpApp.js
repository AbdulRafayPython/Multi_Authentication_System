// Helpers for setting up authenticator-app TOTP (Google Authenticator, Authy, etc.)
const speakeasy = require('speakeasy');
const qrcode = require('qrcode');
const config = require('../config');

const ISSUER = 'MAS';

// Generate a fresh secret + provisioning URI for QR code display.
function generateAppSecret(email) {
  const secret = speakeasy.generateSecret({
    length: 20,
    name: `${ISSUER}:${email}`,
    issuer: ISSUER,
  });
  return {
    base32: secret.base32,
    otpauthUrl: secret.otpauth_url,
  };
}

async function otpauthToDataUrl(otpauthUrl) {
  return qrcode.toDataURL(otpauthUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 240,
  });
}

// Same verification as utils/otp.js — kept here too so app-TOTP is self-contained.
function verifyAppToken(secret, token) {
  if (!secret || !token) return false;
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token: String(token).trim().replace(/\s/g, ''),
    step: config.otp.step,
    digits: config.otp.digits,
    window: config.otp.window,
    algorithm: 'sha1',
  });
}

module.exports = { generateAppSecret, otpauthToDataUrl, verifyAppToken };
