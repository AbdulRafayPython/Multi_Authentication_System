const nodemailer = require('nodemailer');
const config = require('../config');

let transporter = null;

// Treat these placeholder values from .env.example as "not configured"
// so dev environments fall back to console logging instead of failing.
const PLACEHOLDER_USER = /your-email@gmail\.com/i;
const PLACEHOLDER_PASS = /your-16-char-app-password/i;

function smtpConfigured() {
  const { user, pass } = config.smtp;
  if (!user || !pass) return false;
  if (PLACEHOLDER_USER.test(user)) return false;
  if (PLACEHOLDER_PASS.test(pass)) return false;
  return true;
}

function getTransporter() {
  if (transporter) return transporter;
  if (!smtpConfigured()) return null;

  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  });
  return transporter;
}

// ----------------------------------------------------------------------------
// Shared dark-themed wrapper
// ----------------------------------------------------------------------------
function wrap(inner) {
  return `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;
                margin:0 auto;padding:32px;background:#0f172a;color:#e2e8f0;border-radius:12px;">
      ${inner}
      <p style="margin:28px 0 0;color:#64748b;font-size:12px;border-top:1px solid #1e293b;padding-top:16px;">
        MAS Security — sent automatically. Do not reply.
      </p>
    </div>
  `;
}

async function send({ to, subject, text, html }) {
  const t = getTransporter();
  if (!t) {
    console.warn(`[email] SMTP not configured — would send to ${to}: ${subject}`);
    return { delivered: false, dev: true };
  }
  await t.sendMail({ from: config.smtp.from, to, subject, text, html });
  return { delivered: true };
}

// ----------------------------------------------------------------------------
// OTP — used for login
// ----------------------------------------------------------------------------
async function sendOTP(email, otp) {
  console.log(`\n[email] OTP for ${email}: ${otp}\n`);
  return send({
    to: email,
    subject: `MAS verification code: ${otp}`,
    text: `Your MAS verification code is: ${otp}\n\nIt expires in about 30 seconds.`,
    html: wrap(`
      <h2 style="margin:0 0 12px;color:#60a5fa;">Verification Code</h2>
      <p style="margin:0 0 24px;color:#94a3b8;">Use this code to complete your sign-in. It expires in about 30 seconds.</p>
      <div style="font-size:32px;font-weight:700;letter-spacing:8px;background:#1e293b;
                  padding:20px;text-align:center;border-radius:8px;border:1px solid #334155;">
        ${otp}
      </div>
      <p style="margin:24px 0 0;color:#64748b;font-size:13px;">If you didn't request this, ignore this email.</p>
    `),
  });
}

// ----------------------------------------------------------------------------
// Email verification — sent at registration
// ----------------------------------------------------------------------------
async function sendVerificationLink(email, token) {
  const url = `${config.appUrl}/verify-email.html?token=${encodeURIComponent(token)}`;
  console.log(`\n[email] Verify-email link for ${email}: ${url}\n`);
  return send({
    to: email,
    subject: 'Confirm your MAS email address',
    text: `Confirm your email address by visiting: ${url}\n\nThis link expires in 60 minutes.`,
    html: wrap(`
      <h2 style="margin:0 0 12px;color:#60a5fa;">Confirm your email</h2>
      <p style="margin:0 0 24px;color:#94a3b8;">Click the button below to verify your email and finish setting up your MAS account.</p>
      <p style="text-align:center;">
        <a href="${url}" style="display:inline-block;padding:14px 28px;background:linear-gradient(135deg,#6366f1,#8b5cf6);
                color:white;text-decoration:none;border-radius:10px;font-weight:600;">Verify email</a>
      </p>
      <p style="margin:24px 0 0;color:#64748b;font-size:12px;">Or paste this link: ${url}</p>
      <p style="margin:8px 0 0;color:#64748b;font-size:12px;">This link expires in 60 minutes.</p>
    `),
  });
}

// ----------------------------------------------------------------------------
// New-device login alert
// ----------------------------------------------------------------------------
async function sendNewDeviceAlert(email, { ip, device, when }) {
  console.log(`\n[email] New-device alert for ${email}: ${device} @ ${ip}\n`);
  return send({
    to: email,
    subject: 'New sign-in to your MAS account',
    text:
      `A new sign-in was detected on your MAS account.\n\n` +
      `Device: ${device}\nIP: ${ip}\nWhen: ${when}\n\n` +
      `If this wasn't you, change your password immediately and revoke trusted devices from your dashboard.`,
    html: wrap(`
      <h2 style="margin:0 0 12px;color:#fbbf24;">New sign-in detected</h2>
      <p style="margin:0 0 18px;color:#94a3b8;">Someone just signed in to your MAS account.</p>
      <table style="width:100%;border-collapse:collapse;background:#1e293b;border-radius:8px;overflow:hidden;">
        <tr><td style="padding:10px 14px;color:#94a3b8;width:100px;">Device</td><td style="padding:10px 14px;">${device}</td></tr>
        <tr><td style="padding:10px 14px;color:#94a3b8;border-top:1px solid #334155;">IP address</td><td style="padding:10px 14px;border-top:1px solid #334155;">${ip}</td></tr>
        <tr><td style="padding:10px 14px;color:#94a3b8;border-top:1px solid #334155;">When</td><td style="padding:10px 14px;border-top:1px solid #334155;">${when}</td></tr>
      </table>
      <p style="margin:20px 0 0;color:#fca5a5;font-size:13px;">
        If this wasn't you, change your password immediately and revoke trusted devices.
      </p>
    `),
  });
}

// ----------------------------------------------------------------------------
// Recovery-code-used alert
// ----------------------------------------------------------------------------
async function sendRecoveryUsedAlert(email, remaining) {
  return send({
    to: email,
    subject: 'A recovery code was used on your MAS account',
    text: `A backup recovery code was just used to sign in. ${remaining} unused codes remain.\n\nIf this wasn't you, contact support and rotate your credentials.`,
    html: wrap(`
      <h2 style="margin:0 0 12px;color:#fbbf24;">Recovery code used</h2>
      <p style="margin:0 0 18px;color:#94a3b8;">
        A backup recovery code was used to sign in to your account.
        <strong style="color:#e2e8f0;">${remaining}</strong> unused codes remain.
      </p>
      <p style="margin:0;color:#fca5a5;font-size:13px;">If this wasn't you, change your password immediately.</p>
    `),
  });
}

module.exports = {
  sendOTP,
  sendVerificationLink,
  sendNewDeviceAlert,
  sendRecoveryUsedAlert,
};
