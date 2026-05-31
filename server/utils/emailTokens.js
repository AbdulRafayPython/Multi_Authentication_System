const crypto = require('crypto');
const db = require('../database');

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}
function hashToken(t) {
  return crypto.createHash('sha256').update(t).digest('hex');
}

function issue(userId, purpose, ttlMinutes = 60) {
  const token = newToken();
  const expires = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
  db.prepare(
    'INSERT INTO email_tokens (user_id, token_hash, purpose, expires_at) VALUES (?, ?, ?, ?)'
  ).run(userId, hashToken(token), purpose, expires);
  return token;
}

// Consume a token: validate, mark used, return userId or null.
function consume(token, purpose) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT id, user_id, expires_at, used_at
         FROM email_tokens
        WHERE token_hash = ? AND purpose = ?`
    )
    .get(hashToken(token), purpose);
  if (!row) return null;
  if (row.used_at) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  db.prepare("UPDATE email_tokens SET used_at = datetime('now') WHERE id = ?").run(row.id);
  return row.user_id;
}

module.exports = { issue, consume };
