import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Local SQLite adapter. Production selects server/postgres.mjs instead. */
const file = resolve(process.env.HOTEL_DB || 'data/hotel.db');
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });

const sqlite = new DatabaseSync(file);
sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');

sqlite.exec(`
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

export const db = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    return {
      async get(...args) { return statement.get(...args); },
      async all(...args) { return statement.all(...args); },
      async run(...args) { return statement.run(...args); },
    };
  },
};

export async function tx(fn) {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const out = await fn();
    sqlite.exec('COMMIT');
    return out;
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}

/** SQLite tests have no account/RLS layer; the same callback shape keeps one route implementation. */
export async function withUser(_userId, fn) {
  return fn();
}
