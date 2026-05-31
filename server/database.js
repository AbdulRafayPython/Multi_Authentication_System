const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.join(__dirname, 'mas.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ----------------------------------------------------------------------------
// Base tables — created if missing. For an existing `users` table with the old
// shape, the lightweight migrations below add the new columns.
// ----------------------------------------------------------------------------
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    name              TEXT    NOT NULL,
    email             TEXT    NOT NULL UNIQUE,
    password_hash     TEXT,
    pin_hash          TEXT,
    otp_secret        TEXT    NOT NULL,
    otp_method        TEXT    NOT NULL DEFAULT 'email',
    email_verified    INTEGER NOT NULL DEFAULT 0,
    google_id         TEXT UNIQUE,
    failed_attempts   INTEGER NOT NULL DEFAULT 0,
    locked_until      TEXT,
    created_at        TEXT    NOT NULL DEFAULT (datetime('now'))
  );
`);

// ----------------------------------------------------------------------------
// Lightweight migrations BEFORE indexes/other tables reference new columns.
// ----------------------------------------------------------------------------
function ensureColumn(table, col, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
  if (!cols.includes(col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
}
ensureColumn('users', 'pin_hash',        'TEXT');
ensureColumn('users', 'otp_method',      "TEXT NOT NULL DEFAULT 'email'");
ensureColumn('users', 'email_verified',  'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'google_id',       'TEXT');
ensureColumn('users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'locked_until',    'TEXT');

// Make password_hash nullable if migrating from old schema where it was NOT NULL.
// SQLite can't ALTER COLUMN — but for our flow it's fine: we only INSERT NULL
// for OAuth-only users on fresh installs, where the new CREATE TABLE applies.

// ----------------------------------------------------------------------------
// Indexes + remaining tables
// ----------------------------------------------------------------------------
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_users_email     ON users(email);
  CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id);

  CREATE TABLE IF NOT EXISTS recovery_codes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    code_hash   TEXT    NOT NULL,
    used_at     TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_recovery_user ON recovery_codes(user_id);

  CREATE TABLE IF NOT EXISTS trusted_devices (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL,
    device_hash   TEXT    NOT NULL,
    label         TEXT,
    ip            TEXT,
    last_used_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    expires_at    TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_devices_user ON trusted_devices(user_id);
  CREATE INDEX IF NOT EXISTS idx_devices_hash ON trusted_devices(device_hash);

  CREATE TABLE IF NOT EXISTS email_tokens (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    token_hash  TEXT    NOT NULL UNIQUE,
    purpose     TEXT    NOT NULL,
    expires_at  TEXT    NOT NULL,
    used_at     TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_email_tokens_hash ON email_tokens(token_hash);

  CREATE TABLE IF NOT EXISTS login_events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    ip          TEXT,
    user_agent  TEXT,
    success     INTEGER NOT NULL,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_login_events_user ON login_events(user_id);
`);

module.exports = db;
