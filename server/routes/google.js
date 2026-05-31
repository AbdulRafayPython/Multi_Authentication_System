// Google OAuth 2.0 + OpenID Connect — raw implementation (no passport dependency).
// Spec: https://developers.google.com/identity/protocols/oauth2/web-server

const express = require('express');
const crypto = require('crypto');
const https = require('https');
const querystring = require('querystring');

const config = require('../config');
const db = require('../database');
const { generateSecret } = require('../utils/otp');
const { signToken } = require('../utils/jwt');
const devices = require('../utils/devices');

const router = express.Router();

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_HOST = 'oauth2.googleapis.com';
const TOKEN_PATH = '/token';
const USERINFO_HOST = 'openidconnect.googleapis.com';
const USERINFO_PATH = '/v1/userinfo';

function enabled() {
  return !!(config.google.clientId && config.google.clientSecret);
}

// ----------------------------------------------------------------------------
// GET /google — kick off OAuth
// ----------------------------------------------------------------------------
router.get('/google', (req, res) => {
  if (!enabled()) {
    return res.status(501).send('Google OAuth not configured on this server.');
  }
  const state = crypto.randomBytes(16).toString('hex');
  // CSRF: store state in a short-lived cookie and check it on callback.
  res.cookie('oauth_state', state, {
    httpOnly: true, sameSite: 'lax', secure: false, maxAge: 10 * 60 * 1000,
  });

  const params = querystring.stringify({
    client_id: config.google.clientId,
    redirect_uri: config.google.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  });
  res.redirect(`${AUTH_ENDPOINT}?${params}`);
});

// ----------------------------------------------------------------------------
// GET /google/callback — exchange code for tokens, fetch profile, sign-in
// ----------------------------------------------------------------------------
router.get('/google/callback', async (req, res) => {
  try {
    if (!enabled()) return res.status(501).send('Google OAuth not configured.');

    const { code, state, error } = req.query;
    if (error) return res.redirect(`/index.html?oauth_error=${encodeURIComponent(error)}`);
    if (!code) return res.redirect('/index.html?oauth_error=missing_code');

    const cookieState = req.cookies?.oauth_state;
    res.clearCookie('oauth_state');
    if (!cookieState || cookieState !== state) {
      return res.redirect('/index.html?oauth_error=state_mismatch');
    }

    // 1. Exchange code → tokens
    const tokenRes = await postForm(TOKEN_HOST, TOKEN_PATH, {
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: config.google.redirectUri,
      grant_type: 'authorization_code',
    });
    if (!tokenRes.access_token) {
      return res.redirect('/index.html?oauth_error=token_exchange_failed');
    }

    // 2. Get userinfo
    const profile = await getJson(USERINFO_HOST, USERINFO_PATH, tokenRes.access_token);
    const googleId = profile.sub;
    const email = (profile.email || '').toLowerCase();
    const name = profile.name || email.split('@')[0] || 'User';

    if (!googleId || !email) {
      return res.redirect('/index.html?oauth_error=missing_profile');
    }
    if (profile.email_verified === false) {
      return res.redirect('/index.html?oauth_error=email_unverified_at_google');
    }

    // 3. Find or create local user
    let user = db
      .prepare('SELECT id, name, email FROM users WHERE google_id = ?')
      .get(googleId);

    if (!user) {
      // Maybe they registered with the same email earlier — link the account.
      const byEmail = db
        .prepare('SELECT id, name, email FROM users WHERE email = ?')
        .get(email);

      if (byEmail) {
        db.prepare(
          'UPDATE users SET google_id = ?, email_verified = 1 WHERE id = ?'
        ).run(googleId, byEmail.id);
        user = byEmail;
      } else {
        // New OAuth-only account — no password, otp_method = 'app' to avoid sending emails.
        // (We still generate an otp_secret in case they later enable MFA.)
        const info = db.prepare(
          `INSERT INTO users (name, email, otp_secret, otp_method, email_verified, google_id)
           VALUES (?, ?, ?, 'app', 1, ?)`
        ).run(name, email, generateSecret(), googleId);
        user = { id: info.lastInsertRowid, name, email };
      }
    }

    // 4. Per user's choice — Google sign-ins skip MAS's own MFA.
    const sessionToken = signToken({ userId: user.id, email: user.email });
    res.cookie('session', sessionToken, {
      httpOnly: true, sameSite: 'lax', secure: false, maxAge: 60 * 60 * 1000,
    });

    // Record login + alert on new device
    const ip = req.ip || 'unknown';
    const ua = req.headers['user-agent'] || '';
    const deviceLabel = devices.describeAgent(ua);

    const existing = db
      .prepare(
        `SELECT 1 FROM login_events
           WHERE user_id = ? AND success = 1 AND ip = ? AND user_agent = ?
           LIMIT 1`
      )
      .get(user.id, ip, ua);

    db.prepare(
      'INSERT INTO login_events (user_id, ip, user_agent, success) VALUES (?, ?, ?, 1)'
    ).run(user.id, ip, ua);

    if (!existing) {
      const { sendNewDeviceAlert } = require('../utils/email');
      sendNewDeviceAlert(user.email, {
        ip, device: `${deviceLabel} (via Google)`, when: new Date().toUTCString(),
      }).catch(() => {});
    }

    // Redirect to dashboard. We pass the token via fragment so the client JS
    // can stash it in localStorage (the cookie is set too).
    return res.redirect(`/oauth-finish.html#token=${encodeURIComponent(sessionToken)}`);
  } catch (err) {
    console.error('[google/callback]', err);
    return res.redirect('/index.html?oauth_error=server_error');
  }
});

// ----------------------------------------------------------------------------
// Small HTTPS helpers — keep deps minimal
// ----------------------------------------------------------------------------
function postForm(host, path, params) {
  return new Promise((resolve, reject) => {
    const body = querystring.stringify(params);
    const req = https.request(
      {
        host, path, method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 5000,
      },
      (resp) => {
        let buf = '';
        resp.setEncoding('utf8');
        resp.on('data', (c) => (buf += c));
        resp.on('end', () => {
          try { resolve(JSON.parse(buf)); }
          catch (e) { reject(new Error('Bad JSON from ' + host + path)); }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function getJson(host, path, bearerToken) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host, path, method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
        timeout: 5000,
      },
      (resp) => {
        let buf = '';
        resp.setEncoding('utf8');
        resp.on('data', (c) => (buf += c));
        resp.on('end', () => {
          try { resolve(JSON.parse(buf)); }
          catch (e) { reject(new Error('Bad JSON from ' + host + path)); }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

module.exports = router;
