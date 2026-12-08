// SQLite persistence via Node's built-in node:sqlite (no native build step).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,           -- lower-cased display name, used for login
  pin_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  avatar_config TEXT,                      -- JSON {base, sweater, hat, prop}; NULL until first customization
  pos_x REAL NOT NULL,
  pos_y REAL NOT NULL,
  last_seen INTEGER NOT NULL,              -- epoch ms
  sleep_doodles TEXT NOT NULL DEFAULT '[]',-- JSON array of strings
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  cook_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ingredients (
  id TEXT PRIMARY KEY,
  dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  quantity TEXT NOT NULL DEFAULT '',
  aisle TEXT NOT NULL DEFAULT 'OTHER',
  is_bought INTEGER NOT NULL DEFAULT 0,
  claimed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS santa_assignments (
  id TEXT PRIMARY KEY,
  giver_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  receiver_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_purchased INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS wishlist_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  claimed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  is_purchased INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tree_ornaments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  pos_x REAL NOT NULL,                     -- 0..1 relative to tree bounds
  pos_y REAL NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  is_topper INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_topper ON tree_ornaments(is_topper) WHERE is_topper = 1;
CREATE TABLE IF NOT EXISTS stockings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  slot_index INTEGER NOT NULL UNIQUE,
  pattern TEXT NOT NULL,
  primary_color TEXT NOT NULL,
  secondary_color TEXT NOT NULL,
  cuff_name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stocking_items (
  id TEXT PRIMARY KEY,
  stocking_id TEXT NOT NULL REFERENCES stockings(id) ON DELETE CASCADE,
  sender_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  trinket TEXT,
  message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS canvas_strokes (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  path_data TEXT NOT NULL,                 -- JSON [[x,y],...] in WALL_CANVAS coordinates
  color TEXT NOT NULL,
  brush_size REAL NOT NULL,
  stamp_type TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'user',       -- user | system
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
-- Append-only log of fun events for the stats dashboard (grinch flips, pokes, doodles, topper steals, wake-ups...).
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_kind ON events(kind);
-- Running per-user counters (e.g. distance walked, in world units).
CREATE TABLE IF NOT EXISTS counters (
  key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  n REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (key, user_id)
);
CREATE TABLE IF NOT EXISTS minigame_scores (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  level_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  saved INTEGER NOT NULL,
  total INTEGER NOT NULL,
  time_left INTEGER NOT NULL,
  stars INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  UNIQUE(game, level_id, user_id)
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL                       -- JSON
);
`;

const DEFAULT_SETTINGS = {
  grinch_mode_active: false,
  grinch_toggled_by: null,
  grinch_last_toggled_at: 0,
  event_datetime: null, // filled at first boot
  budget_cap: 30,
  exclusions: [],
  is_drawn: false,
  house_name: 'The Chaos House',
};

function migrate(db) {
  db.exec(SCHEMA);
  const ins = db.prepare('INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    let value = v;
    if (k === 'event_datetime') {
      // Christmas Eve 19:00 of the current year (server local time).
      const now = new Date();
      value = new Date(now.getFullYear(), 11, 24, 19, 0, 0).getTime();
    }
    ins.run(k, JSON.stringify(value));
  }
}

export const id = () => randomUUID();
export const now = () => Date.now();

export function getSettings(db) {
  const out = {};
  for (const row of db.prepare('SELECT key, value FROM settings').all()) out[row.key] = JSON.parse(row.value);
  return out;
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

export function logEvent(db, kind, userId = null) {
  db.prepare('INSERT INTO events(kind, user_id, created_at) VALUES (?, ?, ?)').run(kind, userId, now());
}

export function bumpCounter(db, key, userId, by) {
  db.prepare('INSERT INTO counters(key, user_id, n) VALUES (?, ?, ?) ON CONFLICT(key, user_id) DO UPDATE SET n = n + excluded.n')
    .run(key, userId, by);
}

/** Run fn inside a transaction. */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
