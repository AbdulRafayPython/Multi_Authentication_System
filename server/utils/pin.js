const bcrypt = require('bcrypt');
const config = require('../config');

const PIN_RE = /^\d{4,6}$/;

function validatePin(pin) {
  if (typeof pin !== 'string') return 'PIN must be a string of digits.';
  if (!PIN_RE.test(pin)) return 'PIN must be 4 to 6 digits.';
  // Reject trivial PINs — sequential or repeated digits
  if (/^(\d)\1+$/.test(pin)) return 'PIN cannot be a single repeated digit.';
  if (pin === '1234' || pin === '12345' || pin === '123456') return 'PIN is too common.';
  if (pin === '0000' || pin === '00000' || pin === '000000') return 'PIN is too common.';
  return null;
}

async function hashPin(pin) {
  return bcrypt.hash(pin, config.bcrypt.rounds);
}

async function comparePin(pin, hash) {
  if (!hash) return false;
  return bcrypt.compare(pin, hash);
}

module.exports = { validatePin, hashPin, comparePin };
