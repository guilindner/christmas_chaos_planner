// SQLite persistence via Node's built-in node:sqlite (no native build step).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { migrate } from './schema.js';

export {
  SCHEMA,
  DEFAULT_SETTINGS,
  migrate,
  id,
  now,
  getSettings,
  setSetting,
  logEvent,
  bumpCounter,
  tx,
} from './schema.js';

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}
