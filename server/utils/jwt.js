const jwt = require('jsonwebtoken');
const config = require('../config');

// Full session token — issued after OTP verification.
function signToken(payload) {
  return jwt.sign(payload, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: config.jwt.expiresIn,
  });
}

// Temporary token — issued between password verification and OTP entry.
function signTempToken(payload) {
  return jwt.sign({ ...payload, stage: 'otp-pending' }, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: config.jwt.tempExpiresIn,
  });
}

function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });
}

module.exports = { signToken, signTempToken, verifyToken };
