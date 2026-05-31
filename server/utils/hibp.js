// HaveIBeenPwned password check via k-anonymity.
// We send only the first 5 chars of the SHA-1 hash; the server never sees the password.
// https://haveibeenpwned.com/API/v3#PwnedPasswords

const crypto = require('crypto');
const https = require('https');

function sha1Hex(s) {
  return crypto.createHash('sha1').update(s).digest('hex').toUpperCase();
}

function fetchRange(prefix) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      {
        host: 'api.pwnedpasswords.com',
        path: `/range/${prefix}`,
        headers: { 'User-Agent': 'MAS-Crypto-Project', 'Add-Padding': 'true' },
        timeout: 4000,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HIBP HTTP ${res.statusCode}`));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve(body));
      }
    );
    req.on('timeout', () => req.destroy(new Error('HIBP timeout')));
    req.on('error', reject);
  });
}

/**
 * Returns the breach count for the password, or 0 if not found.
 * If the API is unreachable, returns null (treat as "unknown, allow but log").
 */
async function pwnedCount(password) {
  try {
    const hash = sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const body = await fetchRange(prefix);
    for (const line of body.split('\n')) {
      const [hashSuffix, count] = line.trim().split(':');
      if (hashSuffix && hashSuffix.toUpperCase() === suffix) {
        return parseInt(count, 10) || 0;
      }
    }
    return 0;
  } catch (err) {
    console.warn('[hibp] check failed (allowing):', err.message);
    return null;
  }
}

module.exports = { pwnedCount };
