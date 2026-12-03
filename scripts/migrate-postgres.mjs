// Applies the checked-in PostgreSQL schema. Requires DATABASE_DIRECT_URL or DATABASE_URL.
import pg from 'pg';
import { readFile } from 'node:fs/promises';

if (process.env.NODE_ENV !== 'production' && !process.env.DATABASE_URL && !process.env.DATABASE_DIRECT_URL) {
  if (process.env.HOTEL_ENV_FILE !== 'off') {
    try { process.loadEnvFile('.env'); } catch { /* environment variables may already be set */ }
  }
}
const connectionString = process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!connectionString) throw new Error('Set DATABASE_DIRECT_URL or DATABASE_URL before running migrations.');
const sql = await readFile(new URL('../server/migrations/001_postgres.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString, ssl: /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query(sql);
  console.log('PostgreSQL schema migration applied.');
} finally {
  await client.end();
}
