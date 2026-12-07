// SQLite through Node's built-in driver: one file on disk (data/fa1n.db), no database server to run.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

// Each entry upgrades the schema by one version. Append new ones; never edit a shipped migration.
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id             TEXT PRIMARY KEY,
    email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
    username       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name   TEXT NOT NULL,
    bio            TEXT NOT NULL DEFAULT '',
    website        TEXT NOT NULL DEFAULT '',
    location       TEXT NOT NULL DEFAULT '',
    avatar_key     TEXT,
    password_hash  TEXT NOT NULL,
    role           TEXT NOT NULL DEFAULT 'user',
    status         TEXT NOT NULL DEFAULT 'active',
    pinned_work_id TEXT,
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL
  );

  CREATE TABLE sessions (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    user_agent   TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE works (
    id             TEXT PRIMARY KEY,
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title          TEXT NOT NULL,
    caption        TEXT NOT NULL DEFAULT '',
    visibility     TEXT NOT NULL DEFAULT 'public',
    width          INTEGER NOT NULL,
    height         INTEGER NOT NULL,
    tone           TEXT,
    original_key   TEXT NOT NULL,
    display_key    TEXT NOT NULL,
    thumb_key      TEXT NOT NULL,
    original_bytes INTEGER NOT NULL,
    likes_count    INTEGER NOT NULL DEFAULT 0,
    views_count    INTEGER NOT NULL DEFAULT 0,
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL
  );
  CREATE INDEX works_user   ON works(user_id, created_at DESC, id DESC);
  CREATE INDEX works_latest ON works(visibility, created_at DESC, id DESC);
  CREATE INDEX works_top    ON works(visibility, likes_count DESC, created_at DESC, id DESC);

  CREATE TABLE likes (
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id    TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, work_id)
  ) WITHOUT ROWID;
  CREATE INDEX likes_work ON likes(work_id);

  CREATE TABLE follows (
    follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (follower_id, followee_id)
  ) WITHOUT ROWID;
  CREATE INDEX follows_followee ON follows(followee_id);

  CREATE TABLE password_resets (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at    INTEGER
  );
  CREATE INDEX password_resets_user ON password_resets(user_id);

  CREATE TABLE reports (
    id          TEXT PRIMARY KEY,
    work_id     TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    reason      TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    resolved_at INTEGER
  );
  CREATE INDEX reports_open ON reports(resolved_at, created_at DESC);
  `,
  // 2: e-mail confirmation. Each link is for one address, so a link sent before an e-mail change
  // cannot confirm the new one.
  `
  ALTER TABLE users ADD COLUMN email_verified_at INTEGER;

  CREATE TABLE email_confirmations (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email      TEXT NOT NULL COLLATE NOCASE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX email_confirmations_user ON email_confirmations(user_id);
  `,
  // 3: notifications, the weekly e-mail, social links, and arranging a profile (order and collections).
  `
  CREATE TABLE notifications (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type       TEXT NOT NULL,
    work_id    TEXT REFERENCES works(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    read_at    INTEGER
  );
  CREATE UNIQUE INDEX notifications_once ON notifications(user_id, actor_id, type, COALESCE(work_id, ''));
  CREATE INDEX notifications_user ON notifications(user_id, created_at DESC, id DESC);
  CREATE INDEX notifications_unread ON notifications(user_id) WHERE read_at IS NULL;

  ALTER TABLE users ADD COLUMN notify_email INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE users ADD COLUMN digest_sent_at INTEGER;
  ALTER TABLE users ADD COLUMN email_token TEXT;
  ALTER TABLE users ADD COLUMN links TEXT NOT NULL DEFAULT '{}';

  CREATE TABLE collections (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    position   INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX collections_user ON collections(user_id, position);

  ALTER TABLE works ADD COLUMN sort_key INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE works ADD COLUMN collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL;
  UPDATE works SET sort_key = created_at;
  CREATE INDEX works_profile ON works(user_id, sort_key DESC, id DESC);
  CREATE INDEX works_collection ON works(collection_id);
  `,
  // 4: a small copy of each work (about 560 px) for grids and lists on phones. Older works have none and
  // fall back to their thumbnail.
  `
  ALTER TABLE works ADD COLUMN small_key TEXT;
  `,
  // 5: Sign in with Google. google_sub is Google's id for the person; has_password is 0 for accounts that
  // came from Google and never chose a password (they can set one from Settings or by a reset link).
  `
  ALTER TABLE users ADD COLUMN google_sub TEXT;
  ALTER TABLE users ADD COLUMN has_password INTEGER NOT NULL DEFAULT 1;
  CREATE UNIQUE INDEX users_google ON users(google_sub) WHERE google_sub IS NOT NULL;
  `,
  // 6: the language a person reads the site in ('en' or 'ar'), so the e-mails we send them match it.
  `
  ALTER TABLE users ADD COLUMN lang TEXT;
  `,
];

export function openDatabase(file = path.join(config.dataDir, 'fa1n.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  migrate(db);
  return db;
}

function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < MIGRATIONS.length; v += 1) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

// Run fn inside one transaction; nested calls join the outer one.
export function transaction(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}
