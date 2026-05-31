const crypto = require('crypto');
const db = require('../database');

const CODE_COUNT = 10;
// 10 alphanum chars → ~52 bits; formatted as XXXXX-XXXXX
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // omit confusing chars

function generateCode() {
  const bytes = crypto.randomBytes(10);
  let out = '';
  for (let i = 0; i < 10; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return `${out.slice(0, 5)}-${out.slice(5)}`;
}

function hashCode(code) {
  return crypto.createHash('sha256').update(code.replace(/-/g, '').toUpperCase()).digest('hex');
}

function generateAndStore(userId) {
  const codes = Array.from({ length: CODE_COUNT }, () => generateCode());

  const tx = db.transaction((uid, plaintextCodes) => {
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(uid);
    const insert = db.prepare(
      'INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)'
    );
    for (const c of plaintextCodes) insert.run(uid, hashCode(c));
  });
  tx(userId, codes);

  return codes;
}

function consumeCode(userId, code) {
  if (typeof code !== 'string') return false;
  const h = hashCode(code);
  const row = db
    .prepare(
      'SELECT id FROM recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL'
    )
    .get(userId, h);
  if (!row) return false;
  db.prepare("UPDATE recovery_codes SET used_at = datetime('now') WHERE id = ?").run(row.id);
  return true;
}

function remainingCount(userId) {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL')
    .get(userId);
  return row.n;
}

module.exports = { generateAndStore, consumeCode, remainingCount, CODE_COUNT };
