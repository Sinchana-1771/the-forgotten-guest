import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * The hotel's one database: a single SQLite file, opened with Node's built-in
 * `node:sqlite`, so there is no extra service or dependency to run. Every row
 * belongs to a guest; children of an entry (events, steps, letters, cached
 * analyses) are removed with it by foreign-key cascade, which is what makes
 * permanent deletion complete.
 */

const file = resolve(process.env.HOTEL_DB || 'data/hotel.db');
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });

export const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');

db.exec(`
CREATE TABLE IF NOT EXISTS guests (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  tz TEXT NOT NULL DEFAULT 'UTC'
);

CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  no INTEGER NOT NULL,
  client_token TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  why TEXT NOT NULL DEFAULT '',
  next_action TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  return_on TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting','continuing','archived','released')),
  status_at TEXT NOT NULL,
  postponements INTEGER NOT NULL DEFAULT 0,
  UNIQUE (guest_id, client_token)
);
CREATE INDEX IF NOT EXISTS entries_guest ON entries(guest_id, status);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  text TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_entry ON events(entry_id, id);

CREATE TABLE IF NOT EXISTS steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'guest',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS letters (
  id TEXT PRIMARY KEY,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  cycle TEXT NOT NULL,
  created_at TEXT NOT NULL,
  source TEXT NOT NULL,
  model TEXT,
  sent_to_ai INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  entry_title TEXT NOT NULL,
  decision TEXT,
  decided_at TEXT,
  UNIQUE (entry_id, cycle)
);

CREATE TABLE IF NOT EXISTS echo_cache (
  guest_id TEXT PRIMARY KEY REFERENCES guests(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blueprints (
  entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);

export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
