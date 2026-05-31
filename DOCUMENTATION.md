# MAS — Multi-Authentication System
## Complete Project Documentation (Viva-Ready Guide)

> **Read this top to bottom and you'll be able to confidently explain every part of this project — even the cryptography — to anyone, including a viva panel.**

---

## TABLE OF CONTENTS

1. [What This Project Is (In Plain English)](#1-what-this-project-is-in-plain-english)
2. [Why Multi-Factor Authentication Matters](#2-why-multi-factor-authentication-matters)
3. [Technology Stack — What We Used and Why](#3-technology-stack--what-we-used-and-why)
4. [Project Folder Structure](#4-project-folder-structure)
5. [Cryptography Primer (Crash Course)](#5-cryptography-primer-crash-course)
6. [Database — How Data Is Stored](#6-database--how-data-is-stored)
7. [Security Features — Deep Dive](#7-security-features--deep-dive)
   - 7.1 [Password + bcrypt Hashing](#71-password--bcrypt-hashing)
   - 7.2 [Email OTP (TOTP)](#72-email-otp-time-based-one-time-password)
   - 7.3 [Authenticator App TOTP (Google Authenticator)](#73-authenticator-app-totp-google-authenticator)
   - 7.4 [Security PIN](#74-security-pin)
   - 7.5 [Recovery Codes](#75-recovery-codes)
   - 7.6 [Trusted Devices ("Remember This Device")](#76-trusted-devices-remember-this-device)
   - 7.7 [JWT Session Tokens](#77-jwt-session-tokens)
   - 7.8 [Rate Limiting](#78-rate-limiting)
   - 7.9 [Account Lockout](#79-account-lockout)
   - 7.10 [HIBP Password Breach Check](#710-hibp-password-breach-check)
   - 7.11 [CAPTCHA (Cloudflare Turnstile)](#711-captcha-cloudflare-turnstile)
   - 7.12 [Email Verification](#712-email-verification)
   - 7.13 [Google OAuth Sign-In](#713-google-oauth-sign-in)
   - 7.14 [New-Device Login Alerts](#714-new-device-login-alerts)
   - 7.15 [Login Event Logging](#715-login-event-logging)
8. [Step-by-Step Authentication Flows](#8-step-by-step-authentication-flows)
9. [Backend File-by-File Walkthrough](#9-backend-file-by-file-walkthrough)
10. [Frontend File-by-File Walkthrough](#10-frontend-file-by-file-walkthrough)
11. [API Endpoint Reference](#11-api-endpoint-reference)
12. [Viva Q&A — Likely Questions and Answers](#12-viva-qa--likely-questions-and-answers)
13. [Glossary](#13-glossary)

---

# 1. What This Project Is (In Plain English)

**MAS** stands for **Multi-Authentication System**. It is a complete web application that proves a user is who they claim to be by checking multiple independent pieces of evidence before letting them in.

In simple terms: when you log into MAS, the app doesn't just ask for your password. It asks for your password, *then* a one-time code from your email or phone, *then* a secret PIN. Even if a hacker steals your password, they still can't get in — they would also need your phone *and* your PIN.

The application has:

- A **backend** (the server) written in **Node.js + Express**, which holds the database, runs the cryptography, and decides who can log in.
- A **frontend** (the user interface) written in **plain HTML, CSS, and JavaScript**, which shows the login pages, registration form, OTP screen, and dashboard.
- A **database** using **SQLite**, which stores user accounts, hashed passwords, recovery codes, trusted device records, and login history.

The project was built to demonstrate the cryptographic concepts taught in our Cryptography course — hashing, HMAC, TOTP, JWT, password breach checking, and so on — in a working, end-to-end, real-world application.

---

# 2. Why Multi-Factor Authentication Matters

**Single-factor authentication = password only.** This has been the standard for decades, but it has a serious problem: passwords are weak. Users reuse them. Hackers steal them in data breaches. They get phished, keylogged, or guessed.

**Multi-Factor Authentication (MFA)** fixes this by requiring evidence from **two or more independent categories**:

| Category | Examples |
|---|---|
| **Something you know** | Password, PIN, security question |
| **Something you have** | Phone (for SMS/app codes), hardware key, email account |
| **Something you are** | Fingerprint, face scan, voice |

If an attacker gets your password (something you know), they still can't log in because they don't have your phone (something you have). The factors are *independent* — compromising one doesn't compromise the others.

MAS implements **three knowledge/possession factors**:

1. **Password** — something you know
2. **One-Time Password (OTP)** delivered to your email or authenticator app — something you have
3. **Security PIN** — a second something you know

Plus several supporting defences (rate limiting, lockout, breach check, etc.) that make the whole system resistant to brute-force, phishing, and credential-stuffing attacks.

---

# 3. Technology Stack — What We Used and Why

## Backend

| Technology | What it does | Why we chose it |
|---|---|---|
| **Node.js** | JavaScript runtime that lets us run JS on the server | Single language (JS) on frontend and backend; huge ecosystem of cryptographic libraries |
| **Express** | Minimal web framework for handling HTTP requests | Industry standard; simple routing; clean middleware model |
| **SQLite (better-sqlite3)** | File-based relational database | Zero configuration; the entire database is one `.db` file; synchronous API is fast and easy to reason about |
| **bcrypt** | Password hashing library | Designed specifically for passwords; deliberately slow (resistant to brute force); built-in salt |
| **speakeasy** | TOTP / HOTP generator and verifier | Standards-compliant implementation of RFC 6238 (TOTP) and RFC 4226 (HOTP) |
| **qrcode** | Generates QR code images from strings | Used to display authenticator-app enrollment QR codes |
| **jsonwebtoken** | JSON Web Token (JWT) sign/verify | Industry standard for stateless session tokens |
| **nodemailer** | Sends email via SMTP | Sends OTPs, verification links, and security alerts |
| **express-rate-limit** | Rate-limiting middleware | Caps the number of attempts per IP per time window |
| **cors / cookie-parser / dotenv** | Standard utilities | CORS handling, cookie parsing, loading `.env` config |

## Frontend

| Technology | What it does |
|---|---|
| **HTML5** | Page structure |
| **CSS3** (custom) | Glassmorphism design, dark theme, animated background, responsive layout |
| **Vanilla JavaScript** | Form handling, API calls (fetch), UI updates — no framework needed |
| **Cloudflare Turnstile** | Privacy-friendly CAPTCHA widget (loaded from CDN when configured) |

## External APIs

| Service | Purpose |
|---|---|
| **Gmail SMTP** | Delivers OTP and verification emails |
| **HaveIBeenPwned (HIBP)** | Checks if a password has appeared in known data breaches |
| **Cloudflare Turnstile** | CAPTCHA on the login form |
| **Google OAuth 2.0 + OpenID Connect** | "Continue with Google" sign-in |

---

# 4. Project Folder Structure

```
F:\BSCS\CRYPTO\PROJECT\
│
├── server/                       ← Backend (Node.js)
│   ├── server.js                 ← Entry point — starts the HTTP server
│   ├── app.js                    ← Express setup, middleware, route mounting
│   ├── config.js                 ← Loads all settings from .env
│   ├── database.js               ← SQLite schema + migrations
│   ├── .env                      ← Real configuration (secrets)
│   ├── .env.example              ← Template (committed to git)
│   ├── package.json              ← Dependency list
│   │
│   ├── routes/
│   │   ├── auth.js               ← Login, OTP, PIN, recovery, register routes
│   │   ├── account.js            ← Authenticated endpoints (set PIN, generate
│   │   │                            recovery codes, manage devices)
│   │   └── google.js             ← Google OAuth 2.0 flow
│   │
│   ├── middleware/
│   │   ├── authMiddleware.js     ← Validates JWT for protected routes
│   │   └── rateLimiter.js        ← Per-IP rate limits for login/OTP/register
│   │
│   └── utils/
│       ├── hash.js               ← bcrypt wrapper for passwords
│       ├── pin.js                ← bcrypt wrapper for PINs + validation rules
│       ├── otp.js                ← TOTP for email delivery
│       ├── totpApp.js            ← TOTP + QR code for authenticator apps
│       ├── recoveryCodes.js      ← Backup-code generation/consumption
│       ├── devices.js            ← Trusted-device cookies and tracking
│       ├── emailTokens.js        ← Tokens for email verification links
│       ├── email.js              ← Nodemailer transporter + all templates
│       ├── jwt.js                ← Session token + temp token signing
│       ├── hibp.js               ← HaveIBeenPwned k-anonymity check
│       └── turnstile.js          ← Cloudflare CAPTCHA verification
│
├── public/                       ← Frontend (served as static files)
│   ├── index.html                ← Login page
│   ├── register.html             ← Registration page
│   ├── otp.html                  ← OTP entry page
│   ├── pin.html                  ← PIN entry page
│   ├── recovery.html             ← Recovery-code entry page
│   ├── verify-email.html         ← Landing page for email verification links
│   ├── oauth-finish.html         ← Lands here after Google sign-in
│   ├── dashboard.html            ← Main signed-in page
│   ├── security.html             ← Manage MFA, devices, recovery codes
│   ├── css/
│   │   └── style.css             ← All styles
│   └── js/
│       ├── login.js              ← Frontend logic per page
│       ├── register.js
│       ├── otp.js
│       ├── pin.js
│       ├── recovery.js
│       ├── verify-email.js
│       ├── dashboard.js
│       └── security.js
│
├── DOCUMENTATION.md              ← This file
├── implementation_plan           ← Original plan document
├── Project_context.md            ← Initial project requirements
├── MAS_Project_Proposal.docx
└── MAS_Project_Proposal.pdf
```

**Key idea**: backend and frontend are completely separate. The frontend never talks to the database directly — it always goes through HTTP API calls to the backend. This separation is a fundamental security principle: the database is never exposed to the user's browser.

---

# 5. Cryptography Primer (Crash Course)

Before diving into features, here are the cryptographic building blocks the project uses. **Understand these and the rest is easy.**

## 5.1 Hashing vs Encryption — What's the Difference?

| | Hashing | Encryption |
|---|---|---|
| **One-way?** | Yes — cannot be reversed | No — can be decrypted |
| **Output size** | Fixed (e.g., 256 bits) | Variable (usually similar to input size) |
| **Used for** | Passwords, integrity checks, fingerprints | Keeping data secret |
| **Example** | SHA-256, bcrypt | AES, RSA |

A hash is like a **fingerprint** of the data. Two different inputs almost never produce the same hash (this property is called *collision resistance*). Given a hash, you cannot work backward to recover the input — you can only **guess** an input and check if it hashes to the same value.

**Why this matters for passwords**: we never store the actual password. We store the hash. When the user logs in, we hash what they typed and compare hashes. If our database is stolen, the attacker gets hashes, not passwords.

## 5.2 bcrypt — The Right Way to Hash Passwords

A plain hash like SHA-256 is too fast — a modern GPU can compute billions per second, so attackers can brute-force a stolen hash quickly. **bcrypt** solves this with two tricks:

1. **It is deliberately slow.** bcrypt uses a "cost factor" — we set it to **12**, which means the hash function is internally run **2^12 = 4096 times**. This takes ~100 milliseconds per hash, which is fine for one login but disastrous for an attacker trying billions of guesses.

2. **It has a built-in random salt.** A salt is a random value added to the password before hashing. Each user gets a different salt, so even if two users have the same password, their stored hashes look completely different. This defeats "rainbow table" attacks.

A bcrypt hash looks like this:
```
$2b$12$XK0.Wk2NWRSDS.AN.eEeCOtstsHw2vmJyCmHua.S2a66BDrFHbDje
└┬┘ └┬┘ └─────────────────────┬─────────────────────────────┘
 │   │                        └─ 22 chars of salt + 31 chars of hash
 │   └─ cost factor (12)
 └─ algorithm version
```

The salt is **part of the hash string itself** — bcrypt extracts it when verifying.

## 5.3 HMAC — Keyed Hash

**HMAC** = Hash-based Message Authentication Code. It is a hash that uses a **secret key**. Without the key, you cannot produce a valid HMAC for a message. Used to prove that a message came from someone who knows the key.

`HMAC-SHA1` and `HMAC-SHA256` mean "HMAC using SHA-1 (or SHA-256) as the underlying hash."

This is the engine behind both **TOTP** and **JWT** in our project.

## 5.4 TOTP — Time-Based One-Time Password (RFC 6238)

TOTP is how Google Authenticator and our email OTP work.

**The setup**: When a user registers, the server generates a random 20-byte secret key — let's call it `K`. This secret is stored on the server (and, optionally, shown to the user as a QR code so an authenticator app can also store it).

**Generating a code**:

```
T = floor(current_unix_time / 30)     // a counter that ticks every 30 seconds
HMAC = HMAC-SHA1(key=K, message=T)    // produces 20 bytes
code = dynamic_truncate(HMAC) mod 10⁶  // take a 6-digit number from it
```

Because both the server *and* the user's app know the secret `K` and roughly agree on the time, they compute the same 6-digit code independently — without ever talking to each other. The code changes every 30 seconds.

**Verification**: When the user enters a 6-digit code, the server computes the expected code for the current time window and compares. To allow for clock drift, we accept the code that matches **the previous, current, or next** 30-second window (this is the `window: 1` setting).

**Why is TOTP secure?**

- The secret is never transmitted (after initial setup).
- Each code is valid for only 30 seconds.
- An attacker who sees one code cannot generate the next one without the secret.
- Even if an attacker steals an OTP from a phishing page, it expires almost immediately.

## 5.5 JWT — JSON Web Token

A JWT is a small string of three dot-separated base64-encoded parts:

```
HEADER.PAYLOAD.SIGNATURE
```

- **Header**: which algorithm was used (we use `HS256` = HMAC-SHA256).
- **Payload**: the actual data — for us, `{ userId, email, iat (issued-at), exp (expires-at) }`.
- **Signature**: `HMAC-SHA256(header + "." + payload, server_secret)`.

When a JWT comes back to the server, we:

1. Recompute the signature using our secret.
2. Compare it to the signature in the token.
3. If they match, the token is authentic and untampered.
4. If `exp` is past, the token is expired and rejected.

**Why JWTs?**

- **Stateless**: the server doesn't need to store sessions. The token itself contains the user ID. The server can verify it with just the secret.
- **Tamper-proof**: a user cannot change `userId` inside the token because that would invalidate the signature.

We use two kinds of JWT in MAS:
- **Session token** (1-hour expiry) — given after full authentication. Authorizes API access.
- **Temporary token** (5-minute expiry) — given between authentication steps (e.g., after password is correct but before OTP is verified). Has `stage: 'otp-pending'` so it can't be used as a session token.

## 5.6 SHA-256 — Cryptographic Hash Function

A standard one-way hash producing 256 bits (32 bytes). Fast and widely considered secure. We use it to hash:

- **Recovery codes** (so even if the database leaks, the actual codes are not exposed)
- **Trusted-device tokens** (the cookie value is hashed before storage)
- **Email verification tokens** (same reasoning)

We don't use bcrypt for these because (a) they are already long random strings (no brute force possible), and (b) we need fast lookups — bcrypt is too slow when you're just comparing a 32-byte random token.

## 5.7 k-Anonymity (HIBP API)

When we want to check if a password has appeared in a known data breach, we use **HaveIBeenPwned**'s database (over 12 billion compromised passwords). But we can't just send them the password — that would defeat the whole point.

**The k-anonymity trick**:
1. Compute SHA-1 of the password locally → 40 hex characters.
2. Send only the **first 5 characters** of the hash to HIBP.
3. HIBP responds with **every hash they know that starts with those 5 characters** (typically ~500 matches).
4. We search through those 500 ourselves for the rest of our hash.

HIBP never learns which password we checked — they only know we're checking *something* starting with those 5 hex characters, which could be anywhere from 500 to 50,000 different passwords.

---

# 6. Database — How Data Is Stored

The database is a single SQLite file: `server/mas.db`. It has **5 tables**, all created automatically when the server first starts (see `server/database.js`).

## 6.1 Table: `users` — User Accounts

| Column | Type | What it stores | Notes |
|---|---|---|---|
| `id` | INTEGER PRIMARY KEY | Internal user ID | Auto-incremented |
| `name` | TEXT | Display name | E.g., "Ada Lovelace" |
| `email` | TEXT UNIQUE | Email address | Stored lowercase, unique |
| `password_hash` | TEXT | **bcrypt** hash of password | NULL for OAuth-only users |
| `pin_hash` | TEXT | **bcrypt** hash of PIN | NULL until user sets a PIN |
| `otp_secret` | TEXT | TOTP secret (base32) | Used by both email OTP and authenticator app |
| `otp_method` | TEXT | `'email'` or `'app'` | Which delivery method this user uses |
| `email_verified` | INTEGER | 0 or 1 | Email verified via link? |
| `google_id` | TEXT UNIQUE | Google's user ID | NULL unless they signed in with Google |
| `failed_attempts` | INTEGER | Counter for failed logins | Resets on success or after lockout |
| `locked_until` | TEXT | ISO timestamp | NULL or future time = account locked |
| `created_at` | TEXT | When account was created | Auto-set by SQLite |

**Critical security points**:
- We **never** store the password — only the bcrypt hash.
- We **never** store the PIN — only the bcrypt hash.
- The TOTP secret is stored as plaintext (base32) — this is by design; it must be readable to compute codes. **In production this should be encrypted at rest** (we could use AES with a key derived from a master secret). Worth mentioning in viva as a "limitation we're aware of."

Example row:
```sql
SELECT * FROM users WHERE email = 'ada@example.com';
```
```
id              = 1
name            = Ada Lovelace
email           = ada@example.com
password_hash   = $2b$12$XK0.Wk2NWRSDS.AN.eEeCOtstsHw2vmJyCmHua.S2a66BDrFHbDje
pin_hash        = $2b$12$fGQ.HsAB.cR4z9pL7VkXP.WJYqJEZN8Tnpwj0KKWcLZNqQDLNpHKi
otp_secret      = OZIXQLSMME3VEZJRM5WDMYLDLBDUUJTU
otp_method      = app
email_verified  = 1
google_id       = NULL
failed_attempts = 0
locked_until    = NULL
created_at      = 2026-05-31 11:04:35
```

## 6.2 Table: `recovery_codes` — Backup Codes

| Column | Type | What it stores | Notes |
|---|---|---|---|
| `id` | INTEGER PK | Row ID | |
| `user_id` | INTEGER | Owner | Foreign key to `users.id` |
| `code_hash` | TEXT | **SHA-256** of the code (no dashes, uppercase) | We never store the plaintext |
| `used_at` | TEXT | When this code was consumed | NULL = still usable |
| `created_at` | TEXT | When the code was generated | |

**How it works**: When the user clicks "Generate recovery codes", we create 10 random codes like `XK7T9-PMN8C`. We show them ONCE in the browser and hash them with SHA-256 before storing. When the user later enters a code at sign-in, we hash what they typed and look for a matching unused row. If we find one, we mark it `used_at = NOW()` so it can never be used again.

## 6.3 Table: `trusted_devices` — "Remember This Device"

| Column | Type | What it stores | Notes |
|---|---|---|---|
| `id` | INTEGER PK | | |
| `user_id` | INTEGER | Owner | |
| `device_hash` | TEXT | **SHA-256** of the random device token | The plaintext token is in the user's browser cookie |
| `label` | TEXT | Human-readable description | E.g., "Chrome on Windows" |
| `ip` | TEXT | IP address when trust was established | |
| `last_used_at` | TEXT | Last time this device successfully skipped OTP | |
| `expires_at` | TEXT | ISO timestamp | 30 days from creation |
| `created_at` | TEXT | | |

**How it works**: When a user checks "Trust this device for 30 days", the server generates a 32-byte random token, hashes it with SHA-256, stores the hash, and sets the plaintext token as an httpOnly cookie in the browser. On subsequent logins, the cookie comes back, the server hashes it, looks for a matching row, and if found, skips the OTP step.

The plaintext is in the browser, the hash is in the database — **stealing the database doesn't reveal device tokens**.

## 6.4 Table: `email_tokens` — Email Verification Links

| Column | Type | What it stores | Notes |
|---|---|---|---|
| `id` | INTEGER PK | | |
| `user_id` | INTEGER | Owner | |
| `token_hash` | TEXT UNIQUE | **SHA-256** of the random token | |
| `purpose` | TEXT | `'verify'` (or `'reset'` for future password-reset flow) | |
| `expires_at` | TEXT | ISO timestamp | 60 minutes from issue |
| `used_at` | TEXT | NULL until consumed | One-shot — cannot be reused |
| `created_at` | TEXT | | |

Same idea as recovery codes — random token in the URL, hash in the database.

## 6.5 Table: `login_events` — Login History

| Column | Type | What it stores |
|---|---|---|
| `id` | INTEGER PK | |
| `user_id` | INTEGER | |
| `ip` | TEXT | Client IP at time of attempt |
| `user_agent` | TEXT | Browser/OS string |
| `success` | INTEGER | 1 = success, 0 = failure |
| `created_at` | TEXT | When the attempt happened |

This is the audit log. We use it for two things:

1. The **"Recent activity"** panel on the Security page (so the user can see their own history).
2. **New-device detection** — if the user has never logged in successfully from this `(ip, user_agent)` combination before, we email them an alert.

---

# 7. Security Features — Deep Dive

This section explains every security feature in detail: what it is, why it's there, how it works step by step, and where to find it in the code.

## 7.1 Password + bcrypt Hashing

**What it is**: The first authentication factor — *something you know*. The user types a password; we verify it against the stored bcrypt hash.

**Why bcrypt instead of SHA-256?** Plain SHA-256 is too fast — a modern GPU can compute ~10 billion SHA-256s per second. bcrypt is deliberately slow (~100 ms per hash on our hardware). This makes brute-force on a stolen database commercially infeasible.

**How it works**:

**At registration:**
```js
// server/routes/auth.js → /register
const passwordHash = await bcrypt.hash(password, 12);
// Store passwordHash in the database. Password itself is discarded.
```

bcrypt internally:
1. Generates a random 16-byte salt.
2. Runs the Blowfish key-setup function 2^12 = 4096 times.
3. Produces a 60-character hash string that contains the algorithm, cost, salt, and hash.

**At login:**
```js
// server/routes/auth.js → /login
const valid = await bcrypt.compare(password, user.password_hash);
// bcrypt extracts the salt from the stored hash, hashes the typed
// password the same way, and compares. Returns true/false.
```

**Defence against timing attacks**: When the user doesn't exist, we still call `bcrypt.compare` against a dummy hash. This means failed-login responses take the same amount of time whether the email exists or not — an attacker can't probe for valid email addresses by measuring response time.

**Code location**: `server/utils/hash.js`, `server/routes/auth.js` (lines for `/register` and `/login`).

**Viva soundbite**: *"We use bcrypt with cost factor 12, which makes each hash take about 100 milliseconds. Combined with a per-password salt, this defeats both rainbow-table attacks and large-scale brute force on a stolen database."*

## 7.2 Email OTP (Time-Based One-Time Password)

**What it is**: The second authentication factor by default — *something you have* (access to your email account). A 6-digit code, valid for 30 seconds, emailed to the user after they correctly enter their password.

**Standard**: RFC 6238 (TOTP), using HMAC-SHA1 as the underlying hash, 30-second time step, 6-digit output. This is the same standard used by Google Authenticator.

**How it works**:

**At registration**: The server generates a random 20-byte secret (`speakeasy.generateSecret`) and stores it in `users.otp_secret` as a base32-encoded string.

**At login (after password is verified)**:
```js
// server/utils/otp.js
function generateOTP(secret) {
  return speakeasy.totp({
    secret,
    encoding: 'base32',
    step: 30,        // 30-second window
    digits: 6,
    algorithm: 'sha1',
  });
}
```
Inside `speakeasy.totp`:
1. `T = floor(currentUnixTime / 30)` — a counter
2. `H = HMAC-SHA1(secret, T)` — 20 bytes of HMAC output
3. Take the last 4 bits of `H` as an offset
4. Extract 4 bytes starting at that offset (this is "dynamic truncation")
5. Take that 32-bit integer mod 1,000,000 → 6-digit code

The server then emails the code via Nodemailer. The user types it back into the OTP page.

**Verification**:
```js
speakeasy.totp.verify({
  secret, encoding: 'base32',
  token: userInput,
  step: 30, digits: 6, window: 1, algorithm: 'sha1',
});
```
The `window: 1` means we accept codes from the previous, current, or next 30-second window — this tolerates ±30 seconds of clock drift between server and client.

**Why is this secure?**
- The 20-byte secret is never sent over the network (after initial setup).
- Each code is valid for at most 90 seconds.
- An attacker who intercepts one code can't compute the next.
- Even if the email is intercepted, the code expires very quickly.

**Code location**: `server/utils/otp.js`, `server/utils/email.js`, `server/routes/auth.js` (`/login`, `/verify-otp`).

**Viva soundbite**: *"We use TOTP per RFC 6238: a per-user 20-byte secret, HMAC-SHA1 of the current 30-second time slice, and dynamic truncation to extract a 6-digit code. The code expires every 30 seconds, and we accept a ±1 window to tolerate clock drift."*

## 7.3 Authenticator App TOTP (Google Authenticator)

**What it is**: The same TOTP algorithm as 7.2, but the code is generated **on the user's phone** by an app like Google Authenticator, Authy, or 1Password — no email needed. This is more secure than email OTP (no SMTP in the path) and works offline.

**How it works**:

**Enrollment (Security page → "Set up app")**:

1. Server generates a fresh random secret with `speakeasy.generateSecret({ name: 'MAS:email@x.com', issuer: 'MAS' })`.
2. Server creates an `otpauth://` URL that includes the secret. For example:
   ```
   otpauth://totp/MAS:ada@example.com?secret=OZIXQLSMME3VEZJRM5WDMYLDLBDUUJTU&issuer=MAS
   ```
3. Server converts the URL to a QR-code image (using the `qrcode` library) and sends it back as a base64 PNG.
4. The user scans the QR code with their authenticator app — now the app and the server share the secret.
5. The user types the current 6-digit code from the app to **prove** the setup worked.
6. Server verifies the code. If correct, it stores the new secret as `users.otp_secret` and sets `users.otp_method = 'app'`.

**Code location**: `server/utils/totpApp.js`, `server/routes/account.js` (`/totp-app/setup`, `/totp-app/confirm`, `/totp-app/disable`).

**Why is this better than email OTP?**
- No email round-trip → faster and offline-capable.
- Doesn't depend on an external email account being secure.
- Phishing-resistant if combined with passkeys (future enhancement).

**Viva soundbite**: *"For users who set up an authenticator app, we generate an otpauth:// URI containing the TOTP secret, display it as a QR code, and the user's phone scans it. From then on, the phone and the server compute the same TOTP code independently — no email needed."*

## 7.4 Security PIN

**What it is**: A 4 to 6 digit PIN — a **second knowledge factor** required after OTP verification. This means even an attacker who has stolen your password *and* hijacked your email/authenticator still cannot get in without your PIN.

**Validation rules** (in `server/utils/pin.js`):
- Must be 4–6 digits only
- Cannot be a single repeated digit (`0000`, `9999`)
- Cannot be `1234`, `12345`, `123456`, `0000`, `00000`, `000000`

These rules prevent users from defeating the whole purpose by choosing trivially-guessable PINs.

**Storage**: bcrypt hash (cost 12), exactly like passwords. Stored in `users.pin_hash`.

**How it works at login**:
```
1. User submits password → server verifies password → ✓
2. Server emails OTP / waits for app code → user submits → ✓
3. If user.pin_hash is not NULL → return tempToken with stage 'otp-pending'
   plus { nextStep: 'pin' }
4. Frontend navigates to /pin.html
5. User submits PIN → server bcrypt.compare against user.pin_hash → ✓
6. Server issues final session JWT
```

**Setup**: From the Security page, the user can set their PIN. To change it later, they must enter the current PIN first. To remove it, they must enter either the current PIN or the account password.

**Code location**: `server/utils/pin.js`, `server/routes/account.js` (`POST /pin`, `DELETE /pin`), `server/routes/auth.js` (`/verify-pin`).

**Viva soundbite**: *"The PIN is a second knowledge factor, stored as a bcrypt hash like the password. We block trivial PINs like 1234 or 0000. After OTP succeeds, the user must also enter their PIN before we issue a session token."*

## 7.5 Recovery Codes

**What it is**: A set of 10 one-time backup codes, displayed once when the user generates them. If the user loses access to their authenticator app and their email, they can sign in by typing one of these codes — bypassing both OTP and PIN.

**Format**: `XXXXX-XXXXX` — 10 characters from a 32-character alphabet (no confusing chars like `0/O` or `1/I/L`). Each code has about 50 bits of entropy, which is way too much to brute-force.

**Storage**: SHA-256 hash. We do NOT use bcrypt because:
- The codes are already long random strings — no brute force possible.
- We need fast lookups across 10 hashes per user.
- bcrypt would be unnecessary overhead.

**Each code works exactly once**: When consumed, the `used_at` column is set, and future attempts with the same code fail.

**Why is this secure?**
- The plaintext codes are only ever shown once, in the browser. The server doesn't keep a copy.
- 10-char codes from a 32-char alphabet = 32^10 ≈ 10^15 possibilities. Even at 1 million guesses per second, that's 31,000 years.
- Combined with our rate limiter (5 attempts per 5 minutes), the practical attack rate is closer to **1 guess per minute** — making brute force effectively impossible.

**Code location**: `server/utils/recoveryCodes.js`, `server/routes/account.js` (`/recovery-codes/generate`), `server/routes/auth.js` (`/verify-recovery`).

**Viva soundbite**: *"We generate 10 random 10-character codes — about 50 bits of entropy each. We hash them with SHA-256 (bcrypt is overkill for random strings this long). Each code can be redeemed once. After redemption, we mark it used_at so it can never be replayed, and we alert the user by email."*

## 7.6 Trusted Devices ("Remember This Device")

**What it is**: A user-friendly feature: at login, if the user checks "Trust this device for 30 days", they skip the OTP step on subsequent logins from the same browser. They still must enter their password and PIN — so it's two factors, just faster.

**How it works**:

**Establishing trust**:
1. After successful OTP verification, if the user checked the box, server generates a 32-byte random token (`crypto.randomBytes(32).toString('hex')`).
2. Server stores `SHA-256(token)` in `trusted_devices` with a 30-day expiry.
3. Server sets `mas_device` cookie in the browser containing the plaintext token (httpOnly + sameSite=lax).

**Using trust at next login**:
1. User enters email + password → server verifies.
2. Server reads `mas_device` cookie, hashes it, looks for matching row in `trusted_devices`.
3. If found and not expired, server skips OTP and goes straight to PIN entry (or finalizes login if no PIN configured).

**Why httpOnly + sameSite=lax cookies?**
- `httpOnly` means JavaScript on the page cannot read the cookie → defeats XSS theft.
- `sameSite=lax` means the cookie is not sent on cross-site requests → defeats CSRF where another site tries to use the cookie.

**Revocation**: The Security page lists trusted devices and lets the user revoke any of them by clicking "Revoke". This just deletes the row from `trusted_devices` — the cookie still exists in the browser but no longer matches anything.

**Code location**: `server/utils/devices.js`, `server/routes/auth.js` (the `finalizeLogin` helper), `server/routes/account.js` (device list endpoints).

**Viva soundbite**: *"To support remember-this-device, we generate a 32-byte random token, set the plaintext as an httpOnly cookie, and store only the SHA-256 hash on the server. On the next login, we hash the incoming cookie and look it up. The user still needs their password and PIN — we only skip the OTP step. Tokens expire after 30 days and the user can revoke them anytime."*

## 7.7 JWT Session Tokens

**What it is**: After full multi-factor authentication, the server issues a JWT that the browser uses for all subsequent API requests. This proves to the server that the user has already authenticated — without making them log in again on every request.

**Format**: Three base64-encoded parts joined by dots:
```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOjEsImVtYWlsIjoiYWRhQGV4YW1wbGUuY29tIiwiaWF0IjoxNzgwMjI1NTE4LCJleHAiOjE3ODAyMjkxMTh9.kaS8LD-H2E0BrRrcmcpyUfcvp5m9XvzR45yW7L-6ORk
```

Decoded:
- **Header**: `{ "alg": "HS256", "typ": "JWT" }`
- **Payload**: `{ "userId": 1, "email": "ada@example.com", "iat": 1780225518, "exp": 1780229118 }`
- **Signature**: `HMAC-SHA256(header + "." + payload, JWT_SECRET)`

**How it works**:

**Issuing** (after successful MFA):
```js
// server/utils/jwt.js
jwt.sign({ userId, email }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
```

**Verifying** (on every protected request, e.g. `GET /api/auth/me`):
```js
// server/middleware/authMiddleware.js
const token = req.headers.authorization?.slice(7) || req.cookies?.session;
const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
req.user = payload;
```

The signature step is what makes JWTs tamper-proof: if anyone tries to change `userId` from `1` to `2` in the payload, the signature no longer matches and `jwt.verify` throws.

**Two-stage tokens**:
- **Session token** — issued after FULL authentication. Expires in 1 hour.
- **Temporary token** — issued between authentication steps. Has `stage: 'otp-pending'` so it's recognizable. Expires in 5–10 minutes. Used to carry user identity from login → OTP → PIN without re-asking for password.

**The auth middleware refuses temp tokens** by checking for `payload.stage === 'otp-pending'` and rejecting with 401.

**Code location**: `server/utils/jwt.js`, `server/middleware/authMiddleware.js`.

**Viva soundbite**: *"After successful authentication, we issue a JWT signed with HMAC-SHA256 and our server secret. The token contains the user ID and an expiry. On every protected request, we verify the signature — this proves the token came from us and was not tampered with. We use two separate JWT secrets-like flows: a 1-hour session token after full auth, and a 5-minute temporary token between auth steps."*

## 7.8 Rate Limiting

**What it is**: A cap on how many requests one IP address can make to specific endpoints in a time window. Defeats brute-force attacks even when the attacker uses long random guesses.

**Our limits** (`server/middleware/rateLimiter.js`):

| Endpoint | Limit |
|---|---|
| `POST /login` | 5 attempts per 15 minutes per IP |
| `POST /verify-otp`, `/verify-pin`, `/verify-recovery`, `/resend-otp` | 5 attempts per 5 minutes per IP |
| `POST /register`, `/resend-verification` | 5 per hour per IP |

When a limit is exceeded, the server returns HTTP 429 (Too Many Requests) and the client must wait.

**Implementation**: `express-rate-limit` keeps a per-IP counter in memory (in production this would be Redis-backed) and increments it on each matching request.

**Why this matters**:
- Without rate limiting, an attacker could try 1,000,000 PIN combinations per second (PIN is only 4 digits = 10,000 possibilities). They'd brute-force in milliseconds.
- With rate limiting, they get 5 attempts per 5 minutes. To try all 10,000 PINs would take ~7 days — and we lock the account after just 5 failures (see 7.9).

**Viva soundbite**: *"Rate limiting caps how often one IP can hit sensitive endpoints. Combined with account lockout, this turns a 4-digit PIN — which would be brute-forceable in milliseconds without protection — into something that's effectively impossible to guess."*

## 7.9 Account Lockout

**What it is**: After 5 failed authentication attempts on a single account (any factor — wrong password, wrong OTP, wrong PIN), the account is **locked for 15 minutes**, regardless of which IP the requests came from.

**Why this is separate from rate limiting**: Rate limiting is per-IP. An attacker with a botnet could distribute attempts across thousands of IPs to bypass it. Account lockout is per-account — it doesn't matter where the failed attempts came from.

**How it works**:
- Each failed attempt: `users.failed_attempts += 1`.
- If `failed_attempts >= 5`: set `users.locked_until = NOW() + 15 minutes`.
- On every login attempt: check `locked_until` — if it's in the future, return 423 Locked.
- On a successful login: clear `failed_attempts` and `locked_until`.

**Code location**: `server/routes/auth.js` → `bumpFailure()`, `clearFailures()`, `lockoutRemainingMs()` helpers.

**Viva soundbite**: *"After 5 failed attempts on an account — across any IP — we lock it for 15 minutes. This defeats distributed brute-force attacks that would bypass per-IP rate limiting."*

## 7.10 HIBP Password Breach Check

**What it is**: At registration, we check if the chosen password has appeared in any known data breach by querying the HaveIBeenPwned API. If it has — even once — we reject it.

**Why?** Many users reuse passwords. If a user picks `password123`, it has appeared in **2,254,650** breaches. Any attacker running credential-stuffing against email lists has it. Forcing the user to choose something else is a massive security win.

**How the check is done without leaking the password (k-anonymity)**:

```
Step 1 (client/server):
  hash = SHA-1(password)
  // For "password123":  CBFDAC6008F9CAB4083784CBD1874F76618D2A97

Step 2 (server → HIBP):
  GET https://api.pwnedpasswords.com/range/CBFDA
  // Send ONLY the first 5 hex chars

Step 3 (HIBP responses):
  Returns ~500 lines like:
    C6008F9CAB4083784CBD1874F76618D2A97:2254650
    C6010...:73
    ...

Step 4 (server):
  Search for our suffix "C6008F9CAB4083784CBD1874F76618D2A97"
  If found → password is pwned, breach count = 2,254,650
  If not found → password is not in HIBP's database
```

**HIBP never learns the password** — they only see the first 5 hex characters, which match somewhere between 500 and 50,000 distinct passwords. This is the **k-anonymity property**: the password is hidden in a "crowd" of k similar prefixes.

**Code location**: `server/utils/hibp.js`.

**Viva soundbite**: *"At registration, we check the password against HaveIBeenPwned using k-anonymity. We SHA-1 the password locally and send only the first 5 hex characters to HIBP. They return ~500 matching hash suffixes, and we check our actual hash against that list. HIBP never learns the password we're checking."*

## 7.11 CAPTCHA (Cloudflare Turnstile)

**What it is**: A widget on the login page that proves the user is a human, not a bot. Defeats credential-stuffing attacks where bots try millions of leaked email/password pairs against our site.

**Why Cloudflare Turnstile instead of Google reCAPTCHA?** Turnstile is privacy-friendly — it doesn't track users, doesn't show puzzles to most humans, and is free to use without any user-visible cookies.

**How it works**:

1. The login page loads the Turnstile JavaScript widget from Cloudflare's CDN.
2. The widget runs invisible challenges in the user's browser and produces a token if the user looks human.
3. When the user submits the login form, the token is sent to our server alongside email and password.
4. Our server calls `https://challenges.cloudflare.com/turnstile/v0/siteverify` with the token + our secret key. Cloudflare confirms whether the token is valid.
5. If invalid → reject the login attempt entirely.

**Dev-mode fallback**: If `TURNSTILE_SECRET` is empty in `.env`, the verification is skipped (returns `ok: true, skipped: true`). This lets us develop without needing real Cloudflare keys.

**Code location**: `server/utils/turnstile.js`, `server/routes/auth.js` (`/login`).

**Viva soundbite**: *"We use Cloudflare Turnstile on the login page. The widget runs invisible challenges, produces a token, and our server verifies the token with Cloudflare. This stops automated credential-stuffing bots before they reach our password-checking code."*

## 7.12 Email Verification

**What it is**: When a user registers, we email them a link they must click to confirm they own the email address. Until verified, they cannot log in (this is configurable via `REQUIRE_EMAIL_VERIFICATION`).

**Why?**
- Stops people from registering with someone else's email.
- Ensures we have a working email address for future OTP delivery.
- Prevents fake-account spam.

**How it works**:

1. At registration, server generates a 32-byte random token and stores `SHA-256(token)` in `email_tokens` with a 60-minute expiry.
2. Server emails the link: `https://yoursite/verify-email.html?token=<plaintext-token>`.
3. User clicks the link → the verify-email page sends `POST /api/auth/verify-email { token }` to the server.
4. Server hashes the incoming token, looks for a matching unused row in `email_tokens` that hasn't expired. If found → mark `used_at = NOW()`, set `users.email_verified = 1`.
5. Subsequent logins are now allowed.

**Why hash the token before storage?** Same reason as recovery codes — if the database leaks, attackers don't get usable links.

**Code location**: `server/utils/emailTokens.js`, `server/routes/auth.js` (`/verify-email`, `/resend-verification`).

**Viva soundbite**: *"At registration, we email a one-time link containing a 32-byte random token. We store only the SHA-256 hash of the token. Clicking the link sends the plaintext to the server, which hashes it, matches it, and marks the email verified. Tokens expire after 60 minutes and are one-shot."*

## 7.13 Google OAuth Sign-In

**What it is**: A "Continue with Google" button on the login page. Lets users sign in using their Google account instead of (or in addition to) a password.

**Standard**: OAuth 2.0 Authorization Code flow + OpenID Connect for identity.

**How it works** (step by step):

```
1. User clicks "Continue with Google" → browser navigates to
   GET /api/auth/google on our server.

2. Our server:
   - Generates a random `state` token (CSRF protection)
   - Sets the state as a short-lived cookie
   - Redirects the browser to:
     https://accounts.google.com/o/oauth2/v2/auth
       ?client_id=<our-id>
       &redirect_uri=https://oursite/api/auth/google/callback
       &response_type=code
       &scope=openid email profile
       &state=<random>

3. Google shows its sign-in page. User authenticates with Google
   (Google handles their own MFA — we don't see passwords).

4. Google redirects back:
   https://oursite/api/auth/google/callback?code=<authcode>&state=<random>

5. Our server:
   - Verifies state matches the cookie (CSRF check)
   - POSTs the auth code to https://oauth2.googleapis.com/token
     to exchange it for an access token
   - Calls https://openidconnect.googleapis.com/v1/userinfo with
     the access token to get { sub, email, name }
   - Looks up or creates a local user with google_id = sub
   - Issues our own session JWT

6. Server redirects to /oauth-finish.html#token=<jwt>.
7. That page reads the token from the URL fragment, stores it in
   localStorage, and redirects to /dashboard.html.
```

**Per your project decision**: Google sign-ins skip MAS's own MFA, on the assumption that Google's own 2FA is enough. The local account is auto-linked by email if a password-based account with the same email already exists.

**Security considerations**:
- The `state` parameter is required and verified — without it, an attacker could trick a logged-in user into linking their account to the attacker's Google account (CSRF on the OAuth dance).
- We use the Authorization Code flow (not Implicit) so the access token never appears in the URL or browser history.
- We verify Google's claim that `email_verified = true` before trusting the email.

**Code location**: `server/routes/google.js`.

**Viva soundbite**: *"For Google sign-in we implement OAuth 2.0 Authorization Code flow with OpenID Connect. We generate a CSRF state token, redirect the user to Google, receive the auth code on our callback, exchange it server-to-server for an access token, fetch the user's profile, and issue our own JWT. We don't store the user's Google password — Google handles their authentication entirely."*

## 7.14 New-Device Login Alerts

**What it is**: An email automatically sent to the user whenever they sign in successfully from a new device (defined as a new IP + user-agent combination they have never used before).

**Why?** If an attacker steals the user's credentials and signs in, the user gets an email — they can detect the breach and change their password.

**How it works**:
1. After successful authentication, server checks `login_events` for any prior successful row matching `(user_id, ip, user_agent)`.
2. If none → this is a new device → send `sendNewDeviceAlert(email, { ip, device, when })`.
3. The email includes the IP, a parsed device description ("Chrome on Windows"), and a UTC timestamp.

**Code location**: `server/routes/auth.js` → `finalizeLogin()` and `isNewDevice()` helpers; template in `server/utils/email.js`.

**Viva soundbite**: *"Every successful login is logged with IP and user-agent. If we don't find a matching prior success, we email a 'new device' alert to the user. This gives them an out-of-band signal if their account is compromised."*

## 7.15 Login Event Logging

**What it is**: Every login attempt — success or failure — is logged to the `login_events` table with IP, user-agent, and timestamp.

**Used for**:
- The "Recent activity" feed on the Security page.
- New-device detection (7.14).
- Could be used for future analytics or intrusion-detection features.

**Code location**: `server/routes/auth.js` → `recordLogin()` helper.

---

# 8. Step-by-Step Authentication Flows

## 8.1 Registration Flow

```
User opens /register.html
      ↓
Types name, email, password, confirm password
      ↓
Frontend rates password strength (no API call yet)
      ↓
User clicks "Create account" → POST /api/auth/register
      ↓
Server validates input
      ↓
Server checks password against HIBP (k-anonymity SHA-1)
      ↓ if pwned
   reject with breach count
      ↓ if clean
Server checks email is not taken
      ↓
Server bcrypt-hashes password (cost 12, ~100 ms)
      ↓
Server generates 20-byte TOTP secret (base32)
      ↓
Server INSERTs row into users table:
   { name, email, password_hash, otp_secret, otp_method='email', email_verified=0 }
      ↓
If REQUIRE_EMAIL_VERIFICATION=true:
   - Generate random 32-byte token
   - Store SHA-256(token) in email_tokens, expires in 60 min
   - Send verification email with link: /verify-email.html?token=<plain>
      ↓
Server returns { userId, verificationRequired }
      ↓
Frontend shows "Check your inbox" message
      ↓
User clicks the link in their email
      ↓
verify-email.html loads, calls POST /api/auth/verify-email { token }
      ↓
Server hashes token, looks up matching row in email_tokens
      ↓
If valid → mark token used, set users.email_verified=1
      ↓
User can now sign in.
```

## 8.2 Standard Login Flow (No Trusted Device, with PIN)

This is the most complete flow — three factors, all checked.

```
User opens /index.html
      ↓
Types email, password → submit POST /api/auth/login { email, password, captchaToken }
      ↓
Server verifies CAPTCHA token with Cloudflare (if configured)
      ↓
Server looks up user by email (constant-time comparison)
      ↓
Server bcrypt-compares password → ✓
      ↓
Server checks: failed_attempts < 5 AND locked_until in the past → not locked
      ↓
Server checks: email_verified=1 (if required)
      ↓
Server checks mas_device cookie → not present (new device)
      ↓
Server generates current TOTP code from user.otp_secret
      ↓
If otp_method='email' → send code via Nodemailer
If otp_method='app' → user reads it from their phone
      ↓
Server signs temp JWT with stage='otp-pending', expires in 10 min
      ↓
Returns { tempToken, nextStep:'otp', otpMethod, pinRequired:true }
      ↓
Frontend stores tempToken in sessionStorage, navigates to /otp.html
      ↓
User types 6-digit code → submit POST /api/auth/verify-otp { tempToken, otp, rememberDevice }
      ↓
Server verifies tempToken signature + stage
      ↓
Server speakeasy.totp.verify(secret, otp, window=1) → ✓
      ↓
Since user.pin_hash is set:
   Sign new tempToken with factorsCompleted=['password','totp']
   Return { tempToken, nextStep:'pin' }
      ↓
Frontend stores new tempToken, navigates to /pin.html
      ↓
User types PIN → submit POST /api/auth/verify-pin { tempToken, pin, rememberDevice }
      ↓
Server bcrypt-compares PIN → ✓
      ↓
Server: finalizeLogin()
   - Sign final session JWT (1 hour)
   - Set as httpOnly cookie 'session'
   - Check login_events for new device → if new, send email alert
   - INSERT login_events { user_id, ip, ua, success=1 }
   - Clear failed_attempts, locked_until
   - If rememberDevice → generate 32-byte token, store SHA-256, set mas_device cookie
      ↓
Returns { token, user: { id, name, email }, trusted: { days: 30 } }
      ↓
Frontend stores token in localStorage, navigates to /dashboard.html
      ↓
Dashboard calls GET /api/auth/me with Authorization: Bearer <token>
      ↓
Middleware verifies JWT → req.user = { userId, email }
      ↓
Server returns user info → page renders
```

## 8.3 Trusted Device Login Flow

Same as 8.2 but the OTP step is skipped:

```
User submits email + password
      ↓
Server verifies password → ✓
      ↓
Server reads mas_device cookie, hashes it, looks up in trusted_devices
      ↓
Found, not expired → skip OTP
      ↓
If user.pin_hash → return tempToken { nextStep:'pin', trustedDevice:true }
                   (user still has to type PIN)
   Else         → finalizeLogin() immediately
      ↓
Frontend → /pin.html (or directly to dashboard)
```

## 8.4 Recovery Code Login

Used when the user has lost both their authenticator app and their email.

```
Standard login → password verified → OTP page
      ↓
User clicks "Use a recovery code" → /recovery.html
      ↓
User types code (XXXXX-XXXXX format) → POST /api/auth/verify-recovery
      ↓
Server hashes the code (SHA-256), looks for unused matching row in recovery_codes
      ↓
Found → UPDATE row SET used_at = NOW()
      ↓
finalizeLogin() — bypasses both OTP and PIN
      ↓
Server emails the user: "A recovery code was used. N codes remaining."
      ↓
Returns { token, recoveryRemaining }
```

## 8.5 Google OAuth Flow

See section 7.13 above.

---

# 9. Backend File-by-File Walkthrough

## `server/server.js`
```js
const app = require('./app');
const config = require('./config');
app.listen(config.port, () => console.log(`MAS server → http://localhost:${config.port}`));
```
**Job**: The entry point. Imports the Express app, calls `listen()`. That's it.

## `server/app.js`
Sets up Express: CORS, JSON parsing, cookie parsing, mounts all routes, serves the `public/` folder, attaches an error handler.

## `server/config.js`
Loads `.env` via dotenv, exports a single `config` object with all settings (`port`, `jwt.secret`, `smtp.user`, `bcrypt.rounds`, etc.). Centralizing this means we don't sprinkle `process.env.XXX` throughout the code.

## `server/database.js`
Opens the SQLite file, sets WAL mode (better concurrency), runs `CREATE TABLE IF NOT EXISTS` for all 5 tables, runs lightweight column migrations for old `users` tables.

## `server/routes/auth.js` (the main brain)
Defines:
- `POST /register` — create account, optional email verification
- `POST /verify-email` — confirm verification link
- `POST /resend-verification` — resend the link
- `POST /login` — password verify, CAPTCHA check, trusted-device shortcut, dispatch OTP
- `POST /verify-otp` — verify TOTP, advance to PIN or finalize
- `POST /verify-pin` — verify PIN, finalize login
- `POST /verify-recovery` — recovery-code bypass
- `POST /resend-otp` — resend email OTP
- `POST /logout` — clear session cookie
- `GET /me` — protected, returns current user
- `GET /turnstile-config` — public site key for the frontend

Helpers (private to this file):
- `clientInfo(req)` — extract IP and user-agent
- `recordLogin(userId, req, success)` — write to `login_events`
- `isNewDevice(userId, req)` — has this IP+UA succeeded before?
- `bumpFailure(userId)` / `clearFailures(userId)` — manage lockout counter
- `maskEmail(email)` — turn `ada@example.com` → `ad*@example.com`
- `finalizeLogin(req, res, user, opts)` — issues session token, sets cookies, fires new-device alert

## `server/routes/account.js`
Protected endpoints (require valid session JWT). Lets the user manage their own security factors:
- `POST /api/account/pin` — set/change PIN
- `DELETE /api/account/pin` — remove PIN
- `POST /api/account/totp-app/setup` — start authenticator-app setup, returns QR
- `POST /api/account/totp-app/confirm` — confirm a code, persist as primary OTP method
- `POST /api/account/totp-app/disable` — go back to email OTP, rotate secret
- `POST /api/account/recovery-codes/generate` — produce 10 new codes
- `GET  /api/account/recovery-codes/status` — count remaining
- `GET  /api/account/devices` — list trusted devices
- `DELETE /api/account/devices/:id` — revoke one
- `GET  /api/account/activity` — last 10 login events

## `server/routes/google.js`
OAuth 2.0 + OIDC flow. Two endpoints: `GET /google` (start) and `GET /google/callback` (finish). Uses Node's built-in `https` module — no extra OAuth library needed.

## `server/middleware/authMiddleware.js`
For protected routes. Reads JWT from `Authorization: Bearer` header OR `session` cookie. Verifies signature. Rejects temp tokens (those with `stage: 'otp-pending'`). Attaches `req.user`.

## `server/middleware/rateLimiter.js`
Three configured rate limiters:
- `loginLimiter` — 5/15min
- `otpLimiter` — 5/5min (also used for PIN, recovery, resend)
- `registerLimiter` — 5/hour

## `server/utils/hash.js`
`hashPassword(plain)` and `comparePassword(plain, hash)` — thin bcrypt wrappers.

## `server/utils/pin.js`
- `validatePin(pin)` — enforces 4–6 digits + blocks trivial PINs
- `hashPin(pin)`, `comparePin(pin, hash)` — bcrypt wrappers

## `server/utils/otp.js`
TOTP for email delivery — `generateSecret()`, `generateOTP(secret)`, `verifyOTP(secret, token)`.

## `server/utils/totpApp.js`
For authenticator-app setup — `generateAppSecret(email)` produces the `otpauth://` URL, `otpauthToDataUrl(url)` converts it to a base64 PNG QR code, `verifyAppToken(secret, token)` verifies a code.

## `server/utils/recoveryCodes.js`
`generateAndStore(userId)` — produces 10 new codes, hashes them, inserts into DB, returns plaintext array (shown to user once).
`consumeCode(userId, code)` — hash + match + mark used.
`remainingCount(userId)` — count unused.

## `server/utils/devices.js`
`rememberDevice(userId, label, ip)` — generate 32-byte token, store hash, return plaintext for cookie.
`isTrusted(userId, token)` — hash + match + check expiry + update last_used_at.
`listDevices(userId)`, `revokeDevice(userId, id)`, `describeAgent(uaString)`.

## `server/utils/emailTokens.js`
`issue(userId, purpose, ttlMinutes)` — generate token, store hash, return plaintext.
`consume(token, purpose)` — validate + mark used + return userId.

## `server/utils/email.js`
Nodemailer transporter setup. Templates for: OTP code, verification link, new-device alert, recovery-code-used alert. Falls back to console logging if SMTP isn't configured (dev mode).

## `server/utils/jwt.js`
`signToken(payload)` — 1h session token.
`signTempToken(payload)` — 5min temp token with `stage: 'otp-pending'`.
`verifyToken(token)` — verify signature, returns payload or throws.

## `server/utils/hibp.js`
`pwnedCount(password)` — SHA-1, send first 5 hex chars to api.pwnedpasswords.com, search response for our suffix. Returns breach count or 0.

## `server/utils/turnstile.js`
`verify(token, remoteip)` — POSTs to Cloudflare's siteverify endpoint, returns `{ ok, reason }`. Returns `ok:true, skipped:true` if no secret configured (dev mode).

---

# 10. Frontend File-by-File Walkthrough

The frontend is entirely static — HTML + CSS + vanilla JavaScript. No build step, no framework. The browser fetches the pages and JS, and the JS makes API calls to the backend.

| File | Purpose |
|---|---|
| `public/index.html` | Login page. Email + password + CAPTCHA + Google button. |
| `public/register.html` | Registration form with password strength meter. |
| `public/otp.html` | OTP entry. 6-digit input with auto-submit, 30s timer, resend button, "use recovery code" link, remember-device checkbox. |
| `public/pin.html` | PIN entry. 4–6 digit input. |
| `public/recovery.html` | Recovery code entry. Auto-formats `XXXXX-XXXXX`. |
| `public/verify-email.html` | Lands here when the user clicks the verification link in their email. Calls `/verify-email` on load. |
| `public/oauth-finish.html` | Lands here after Google sign-in. Reads JWT from URL fragment, stores it, redirects to dashboard. |
| `public/dashboard.html` | Main signed-in page. Shows account info, factor list, link to Security page. |
| `public/security.html` | Manage MFA: setup TOTP app (QR modal), set/change/remove PIN, generate recovery codes, view trusted devices, view recent activity. |
| `public/css/style.css` | All styles. Dark theme with glassmorphism cards, animated background, responsive layout. |
| `public/js/*.js` | One JS file per HTML page. Each handles its form, calls the API with `fetch`, navigates on success. |

**Key frontend patterns**:

- **Form submission**: `e.preventDefault()` to stop browser navigation, then `fetch()` to call the API, then handle the response.
- **Storage**: `sessionStorage` for short-lived state like `tempToken` (cleared when tab closes), `localStorage` for the final session JWT (persists across tabs).
- **Navigation**: `window.location.href = '/next-page.html'` to advance.
- **Auto-submit**: OTP page auto-submits when 6 digits are typed (`if (otpEl.value.length === 6) form.requestSubmit()`).
- **No XSS risk**: We use `textContent` / `escape()` everywhere we render user-supplied data.

---

# 11. API Endpoint Reference

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | — | Health check |
| POST | `/api/auth/register` | — | Create account |
| POST | `/api/auth/verify-email` | — | Confirm email link |
| POST | `/api/auth/resend-verification` | — | Resend verification link |
| POST | `/api/auth/login` | — | Password verify, dispatch OTP |
| POST | `/api/auth/verify-otp` | tempToken | Verify OTP, advance |
| POST | `/api/auth/verify-pin` | tempToken | Verify PIN, finalize |
| POST | `/api/auth/verify-recovery` | tempToken | Recovery-code bypass |
| POST | `/api/auth/resend-otp` | tempToken | Resend email OTP |
| POST | `/api/auth/logout` | — | Clear session cookie |
| GET | `/api/auth/me` | JWT | Current user info |
| GET | `/api/auth/turnstile-config` | — | Public CAPTCHA site key |
| GET | `/api/auth/google` | — | Start Google OAuth |
| GET | `/api/auth/google/callback` | — | Finish Google OAuth |
| POST | `/api/account/pin` | JWT | Set/change PIN |
| DELETE | `/api/account/pin` | JWT | Remove PIN |
| POST | `/api/account/totp-app/setup` | JWT | Get QR code |
| POST | `/api/account/totp-app/confirm` | JWT | Confirm app setup |
| POST | `/api/account/totp-app/disable` | JWT | Disable app, back to email |
| POST | `/api/account/recovery-codes/generate` | JWT | Generate 10 new codes |
| GET | `/api/account/recovery-codes/status` | JWT | Count remaining |
| GET | `/api/account/devices` | JWT | List trusted devices |
| DELETE | `/api/account/devices/:id` | JWT | Revoke one |
| GET | `/api/account/activity` | JWT | Last 10 login events |

---

# 12. Viva Q&A — Likely Questions and Answers

### Q1: What does "multi-factor authentication" mean and why do we need it?

**A**: It means verifying identity using more than one independent piece of evidence. The three classic categories are *something you know* (password, PIN), *something you have* (phone, hardware key), and *something you are* (fingerprint, face). MFA matters because passwords alone are weak — they get phished, reused, leaked in breaches. With MFA, even if an attacker steals one factor, they still can't get in without the others.

### Q2: How are passwords stored in your database?

**A**: We never store the actual password — only its **bcrypt hash**. bcrypt is a slow, salted hashing algorithm specifically designed for passwords. We use a cost factor of 12, which means each hash takes about 100 milliseconds to compute. This is fine for one login but makes brute-force attacks on a stolen database commercially infeasible. The salt is unique per password and is embedded in the hash string itself.

### Q3: What is the difference between hashing and encryption?

**A**: Hashing is **one-way** — you can't reverse it. Encryption is **two-way** — given the key, you can decrypt back to the original. We hash passwords because we never need to recover them; we only need to check if a typed password matches. We use hashing (not encryption) for passwords, PINs, recovery codes, device tokens, and email-verification tokens.

### Q4: How does the OTP work? Explain TOTP.

**A**: TOTP stands for Time-Based One-Time Password, defined in RFC 6238. At registration, the server generates a random 20-byte secret unique to each user. When the user needs to log in, both the server and the user's app (or our email-generation code) compute:

```
T = floor(current_unix_time / 30)
code = HMAC-SHA1(secret, T) → truncate to 6 digits
```

Because both sides know the secret and roughly agree on the time, they compute the same code without communicating. The code changes every 30 seconds and is valid for at most about 90 seconds (we allow one window of clock drift on either side).

### Q5: Why is JWT secure if anyone can decode it?

**A**: A JWT has three parts: header, payload, signature. The header and payload are base64-encoded — anyone can read them. The security comes from the **signature**, which is `HMAC-SHA256(header.payload, server_secret)`. Without the server secret, an attacker cannot produce a valid signature. If they try to tamper with the payload — say, changing `userId` from 1 to 2 — the signature no longer matches and the server rejects the token. So JWTs are not confidential, they are *authenticated*.

### Q6: How does the "Remember this device" feature work?

**A**: When the user checks the box, the server generates a 32-byte cryptographically-random token, hashes it with SHA-256, and stores the hash in the `trusted_devices` table. The plaintext token is set as an httpOnly cookie in the browser. On future logins from that browser, the cookie comes back, we hash it, look up the matching row, and skip the OTP step. The cookie is httpOnly so JavaScript can't steal it via XSS, and sameSite=lax so it isn't sent on cross-site requests (CSRF protection). It expires after 30 days, and the user can revoke any trusted device from the Security page.

### Q7: How do you prevent brute-force attacks?

**A**: Three layers:

1. **Rate limiting** per IP — 5 login attempts per 15 minutes, 5 OTP/PIN attempts per 5 minutes.
2. **Account lockout** per user — after 5 failed attempts (any factor), the account is locked for 15 minutes regardless of which IP they came from.
3. **CAPTCHA** on the login page — Cloudflare Turnstile blocks automated bots before they reach our password-checking code.

Together, these turn a 4-digit PIN (only 10,000 possibilities) — which would be brute-forceable in milliseconds without protection — into something effectively impossible to guess.

### Q8: How does HIBP password breach checking work without leaking the password?

**A**: We use the **k-anonymity** model. We compute SHA-1 of the password locally — 40 hex characters. We send only the first 5 characters to HaveIBeenPwned. They reply with every hash in their database that starts with those 5 characters — typically about 500 of them. We search through those 500 ourselves for the rest of our hash. If we find it, the password has been breached and we reject it. HIBP never learns the actual password — they only see 5 hex characters, which match somewhere between 500 and 50,000 distinct possible passwords.

### Q9: Why do you use TWO JWTs — a "temp token" and a "session token"?

**A**: After the user enters their correct password, we need to remember that fact while they enter their OTP and then their PIN — but they aren't fully authenticated yet, so we can't give them a session token. So we issue a **temporary token** with `stage: 'otp-pending'` and a 5–10 minute expiry. This token carries the user's identity through the multi-step flow. The auth middleware specifically rejects temp tokens for normal API calls. Once the user clears all factors, we issue a real **session token** with a 1-hour expiry.

### Q10: What happens if someone loses their phone AND their email access?

**A**: They use a **recovery code**. We generate 10 random 10-character backup codes when the user enables MFA, show them once, and store only SHA-256 hashes. The user is supposed to save these somewhere safe (password manager, paper). At login, they can click "Use a recovery code" and enter one — it bypasses both OTP and PIN. Each code works exactly once; we mark it as used and the user gets an email alert.

### Q11: Why don't you use bcrypt for recovery codes too?

**A**: Three reasons:
1. **Brute force isn't a concern** — the codes have ~50 bits of entropy (32^10), too many to guess.
2. **We need fast lookups** — checking which of 10 hashes matches needs to be quick. bcrypt is deliberately slow.
3. **We pre-hash** before lookup so the comparison is a single indexed SHA-256 — much faster than 10 bcrypt comparisons.

The same reasoning applies to device tokens and email verification tokens: they are already long random strings, so SHA-256 is enough.

### Q12: What is HMAC and why use it?

**A**: HMAC stands for Hash-based Message Authentication Code. It's a hash function combined with a secret key — `HMAC(K, M)` produces a tag that proves two things:
1. The message hasn't been tampered with (integrity).
2. It was produced by someone who knows the key (authenticity).

Without the key, you cannot produce a valid tag. We use it in:
- **TOTP** — `HMAC-SHA1(secret, time_counter)` produces the OTP code.
- **JWT** — `HMAC-SHA256(header.payload, JWT_SECRET)` produces the signature.

### Q13: How does Google OAuth work in your project?

**A**: We use OAuth 2.0 with the Authorization Code flow plus OpenID Connect.

1. User clicks "Continue with Google" → we redirect to `accounts.google.com` with our client ID and a `state` token for CSRF protection.
2. User authenticates with Google directly (we never see their password).
3. Google redirects back to our callback URL with a one-time `code`.
4. Our server exchanges the code for an access token by calling Google's token endpoint server-to-server with our client secret.
5. We call Google's userinfo endpoint to get the user's email and Google ID.
6. We look up or create a local account and issue our own session JWT.

The `state` parameter is critical — without it, an attacker could trick a logged-in user into linking their account to the attacker's Google identity (a kind of CSRF on the OAuth dance).

### Q14: What's a "salt" and why does bcrypt have one?

**A**: A salt is a random value mixed into the password before hashing. It serves two purposes:

1. **Defeats rainbow tables**: precomputed tables that map common-password hashes back to their plaintexts. With a per-password salt, the attacker would need a separate rainbow table for every possible salt — impossible.
2. **Defeats identical-password detection**: if two users pick `password123`, their stored hashes look completely different because they have different salts.

bcrypt generates a 16-byte random salt automatically for each password and embeds it in the hash string. We never have to handle the salt manually.

### Q15: What database do you use and why SQLite?

**A**: SQLite via the `better-sqlite3` Node library. SQLite is a single-file database — the entire database is one `.db` file on disk. We chose it because:
- **Zero configuration** — no server to install or run.
- **Synchronous API** — easier to reason about than async-everywhere drivers.
- **Sufficient for our scale** — single-machine, low-concurrency demo.

For production at scale, we would migrate to PostgreSQL or MySQL, but the SQL we write is fairly standard so the migration would be minimal.

### Q16: How do you handle the user-agent spoofing problem for device trust?

**A**: We don't claim user-agent strings are unforgeable — they're trivially spoofable. The trust comes from the **random 32-byte token** in the httpOnly cookie. The user-agent is just a *label* for the user's benefit, so they can recognize "Chrome on Windows" in their device list. The token is what actually grants trust, and stealing the token requires either malware on the user's machine or a successful XSS attack — both far more serious compromises that MFA can't realistically defend against on its own.

### Q17: How does email verification prevent attacks?

**A**: At registration we generate a 32-byte random token, store its SHA-256 hash in `email_tokens`, and email the plaintext to the user as part of a verification link. Clicking the link confirms two things: (a) the user controls that email account, and (b) the address actually exists. Until verified, login is blocked. This prevents people from registering with someone else's email, and it ensures we have a working address for future OTP delivery.

### Q18: How does the OTP "window" parameter work in TOTP?

**A**: TOTP is time-based, so server clock and user clock must agree. In practice they drift by a few seconds. The `window` parameter says "accept codes from N steps before or after the current time". We use `window: 1`, meaning ±1 step (±30 seconds). So a code is valid for the 30-second window it was generated in, plus the one before and the one after — total up to 90 seconds. Setting `window: 0` would be more secure but break for users with even slightly skewed clocks.

### Q19: Where could an attacker realistically get in?

**A**: Be honest in viva — every system has weaknesses. Realistic attack surfaces:

1. **Phishing**: An attacker creates a fake MAS login page, captures the user's credentials and OTP, and replays them within 30 seconds. Defence: passkeys (future enhancement), domain-bound credentials.
2. **Endpoint malware**: If the user's machine is compromised, MFA can't help. Defence: device security, attestation.
3. **Compromised email account**: If the user's email is hacked, the attacker gets OTPs too. Defence: encourage authenticator-app TOTP over email.
4. **Database compromise**: If our server is breached, the attacker gets bcrypt hashes (slow to crack) and TOTP secrets (would let them generate codes). Defence: encrypt TOTP secrets at rest with an HSM-protected key.
5. **JWT secret leak**: If `JWT_SECRET` leaks, an attacker can forge any session token. Defence: rotate secrets, store in a secret manager.

A good viva answer acknowledges these openly — it shows you understand security is layered, not absolute.

### Q20: What would you improve given more time?

**A** (a few realistic items):

1. **WebAuthn / passkeys** — adds a phishing-resistant possession factor.
2. **Encrypt TOTP secrets at rest** using AES-GCM with a key managed outside the database.
3. **Refresh tokens** — currently sessions expire after 1 hour with no renewal; a refresh-token flow would let sessions last longer safely.
4. **Stronger CSRF protection** — currently relying on sameSite=lax cookies; should add CSRF tokens for state-changing requests.
5. **Audit log** — log all sensitive admin actions (factor changes, device revocations).
6. **Forgot-password flow** — currently no way to recover a forgotten password; should add email-based reset.
7. **Move secrets to a vault** — `.env` is fine for a demo but for production secrets should live in a managed service.

---

# 13. Glossary

| Term | Definition |
|---|---|
| **MFA** | Multi-Factor Authentication — proving identity with 2+ independent factors. |
| **TOTP** | Time-based One-Time Password (RFC 6238) — codes that change every 30 seconds. |
| **HOTP** | HMAC-based One-Time Password (RFC 4226) — counter-based version of TOTP. |
| **HMAC** | Hash-based Message Authentication Code — hash with a secret key. |
| **SHA-1, SHA-256** | Standard cryptographic hash functions. SHA-1 is mostly retired but still safe for HMAC use. SHA-256 is current best practice. |
| **bcrypt** | A slow, salted password hashing algorithm specifically designed to be resistant to brute force. |
| **JWT** | JSON Web Token — a signed, base64-encoded payload used as a stateless session token. |
| **HS256** | HMAC-SHA256 — the JWT signing algorithm we use. |
| **Salt** | Random data added to a password before hashing to defeat rainbow tables. |
| **bcrypt cost factor** | The exponent in the work-factor formula: cost 12 means 2^12 = 4096 internal iterations. |
| **OAuth 2.0** | Industry standard delegation protocol for sign-in via third parties (Google, GitHub, etc.). |
| **OIDC** | OpenID Connect — an identity layer on top of OAuth 2.0. |
| **CSRF** | Cross-Site Request Forgery — when another site tricks the browser into making authenticated requests to your site. Defeated by sameSite cookies and CSRF tokens. |
| **XSS** | Cross-Site Scripting — injecting attacker-controlled JavaScript into a page. Defeated by escaping output and httpOnly cookies. |
| **k-anonymity** | A privacy property: a record is hidden in a crowd of at least k similar records. Used by HIBP password lookup. |
| **HIBP** | HaveIBeenPwned — Troy Hunt's database of passwords leaked in known breaches. |
| **CAPTCHA** | A "Completely Automated Public Turing test to tell Computers and Humans Apart" — a bot-detection widget. |
| **Cloudflare Turnstile** | Cloudflare's privacy-friendly CAPTCHA alternative. |
| **Rate limiting** | Capping how many requests a client can make in a time window. |
| **Account lockout** | Temporarily disabling an account after too many failures. |
| **Session token** | A token (we use JWT) that proves a user is currently logged in. |
| **Authorization Code flow** | OAuth flow where the server-to-server step exchanges a one-time code for an access token. |
| **otpauth:// URI** | The standard URI scheme for sharing TOTP secrets with authenticator apps. |
| **WAL (Write-Ahead Logging)** | A SQLite mode that improves concurrent performance. |
| **httpOnly cookie** | A cookie that JavaScript cannot read — protects against XSS theft. |
| **sameSite=lax** | A cookie attribute that prevents the cookie from being sent on most cross-site requests — protects against CSRF. |
| **Base32** | An encoding using letters A-Z and digits 2-7 — used for TOTP secrets because it's case-insensitive and easy to type. |
| **Base64** | An encoding using letters, digits, +, / — used in JWTs to make binary data URL-safe. |

---

## Final Tips for the Viva

1. **Speak in flows, not features**: When asked "explain your login", walk through what happens step by step, not "we have these features." A flow is concrete and shows understanding.

2. **Tie every feature back to a threat**: "We use bcrypt *to defend against* brute force on stolen databases." Always state the *why*, not just the *what*.

3. **Name the standards**: RFC 6238 (TOTP), RFC 4226 (HOTP), OAuth 2.0, HMAC-SHA256. This signals depth.

4. **Be honest about limits**: If asked about phishing resistance, admit that TOTP can still be phished and mention passkeys as the modern solution. Honesty about limits beats overclaiming.

5. **Know the table layout cold**: Be ready to answer "what's stored in the `users` table" without looking. The schema is small enough to memorize.

6. **Practise the cryptography primer (section 5)** until you can explain hashing-vs-encryption, bcrypt cost, TOTP, and JWT signing in your own words without looking at notes. These are the most-asked viva topics by far.

---

*End of document. You're ready. Good luck!*
