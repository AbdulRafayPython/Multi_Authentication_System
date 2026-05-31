const bcrypt = require('bcrypt');
const config = require('../config');

async function hashPassword(plain) {
  return bcrypt.hash(plain, config.bcrypt.rounds);
}

async function comparePassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

module.exports = { hashPassword, comparePassword };
