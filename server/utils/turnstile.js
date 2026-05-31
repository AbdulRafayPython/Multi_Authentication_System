// Cloudflare Turnstile server-side verification.
// https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
//
// Set TURNSTILE_SECRET in .env to enable. If not set, verification is skipped
// (dev mode). For local testing you can use Cloudflare's always-passing test keys:
//   site key:   1x00000000000000000000AA
//   secret key: 1x0000000000000000000000000000000AA

const https = require('https');
const config = require('../config');

function postForm(host, path, params) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(params).toString();
    const req = https.request(
      {
        host,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 4000,
      },
      (res) => {
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (buf += c));
        res.on('end', () => {
          try { resolve(JSON.parse(buf)); }
          catch (e) { reject(e); }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Turnstile timeout')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function verify(token, remoteip) {
  if (!config.turnstile.secret) {
    // CAPTCHA disabled in this environment — accept everything.
    return { ok: true, skipped: true };
  }
  if (!token) return { ok: false, reason: 'missing-token' };

  try {
    const res = await postForm(
      'challenges.cloudflare.com',
      '/turnstile/v0/siteverify',
      { secret: config.turnstile.secret, response: token, remoteip: remoteip || '' }
    );
    return { ok: !!res.success, reason: res.success ? null : (res['error-codes'] || []).join(',') };
  } catch (err) {
    console.warn('[turnstile] verify failed:', err.message);
    // Fail-open in dev; flip to fail-closed in production if desired.
    return { ok: true, error: err.message };
  }
}

module.exports = { verify };
