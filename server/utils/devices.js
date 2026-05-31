const crypto = require('crypto');
const db = require('../database');

const TRUST_DAYS = 30;
const TRUST_MS = TRUST_DAYS * 24 * 60 * 60 * 1000;

function newDeviceToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function rememberDevice(userId, label, ip) {
  const token = newDeviceToken();
  const expires = new Date(Date.now() + TRUST_MS).toISOString();
  db.prepare(
    `INSERT INTO trusted_devices (user_id, device_hash, label, ip, expires_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(userId, hashToken(token), label || null, ip || null, expires);
  return { token, expiresAt: expires, days: TRUST_DAYS };
}

function isTrusted(userId, token) {
  if (!token) return false;
  const row = db
    .prepare(
      `SELECT id, expires_at FROM trusted_devices
       WHERE user_id = ? AND device_hash = ?`
    )
    .get(userId, hashToken(token));
  if (!row) return false;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM trusted_devices WHERE id = ?').run(row.id);
    return false;
  }
  db.prepare("UPDATE trusted_devices SET last_used_at = datetime('now') WHERE id = ?").run(row.id);
  return true;
}

function listDevices(userId) {
  return db
    .prepare(
      `SELECT id, label, ip, last_used_at, expires_at, created_at
       FROM trusted_devices WHERE user_id = ? ORDER BY last_used_at DESC`
    )
    .all(userId);
}

function revokeDevice(userId, id) {
  const r = db
    .prepare('DELETE FROM trusted_devices WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return r.changes > 0;
}

function describeAgent(uaString) {
  if (!uaString) return 'Unknown device';
  const ua = uaString.toLowerCase();
  let browser = 'Browser';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('chrome/')) browser = 'Chrome';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('safari/')) browser = 'Safari';
  let os = 'Unknown OS';
  if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os')) os = 'macOS';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS';
  else if (ua.includes('linux')) os = 'Linux';
  return `${browser} on ${os}`;
}

module.exports = {
  rememberDevice,
  isTrusted,
  listDevices,
  revokeDevice,
  describeAgent,
  TRUST_DAYS,
};
