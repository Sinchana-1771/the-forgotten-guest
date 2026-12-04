// Copies one explicitly selected local guest into one registered Supabase account.
// Without MIGRATE_GUEST_ID and MIGRATE_ACCOUNT_EMAIL this performs a read-only inventory only.
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { resolve } from 'node:path';
import { postgresConnectionOptions } from '../server/postgres-config.mjs';

try { process.loadEnvFile('.env'); } catch { /* deployment secrets may already be present */ }
const source = resolve(process.env.HOTEL_DB || 'data/hotel.db');
const sqlite = new DatabaseSync(source, { readOnly: true });
const guests = sqlite.prepare(`
  SELECT g.id, g.created_at, g.tz, COUNT(e.id) AS entries
  FROM guests g LEFT JOIN entries e ON e.guest_id = g.id
  GROUP BY g.id ORDER BY entries DESC, g.created_at
`).all();

console.log(`SQLite backup inspected read-only: ${source}`);
console.table(guests.map((guest) => ({ id: guest.id, entries: Number(guest.entries), created: guest.created_at, timezone: guest.tz })));
const guestId = process.env.MIGRATE_GUEST_ID;
const email = String(process.env.MIGRATE_ACCOUNT_EMAIL || '').trim().toLowerCase();
if (!guestId || !email) {
  console.log('Inventory only. Set MIGRATE_GUEST_ID and MIGRATE_ACCOUNT_EMAIL to copy one guest.');
  sqlite.close();
  process.exit(0);
}
const selected = guests.find((guest) => guest.id === guestId);
if (!selected) throw new Error('MIGRATE_GUEST_ID was not found in the SQLite backup.');
const connectionString = process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!connectionString) throw new Error('Set DATABASE_DIRECT_URL or DATABASE_URL before importing.');

const entries = sqlite.prepare('SELECT * FROM entries WHERE guest_id = ? ORDER BY no').all(guestId);
const events = sqlite.prepare('SELECT * FROM events WHERE guest_id = ? ORDER BY id').all(guestId);
const letters = sqlite.prepare('SELECT * FROM letters WHERE guest_id = ? ORDER BY created_at').all(guestId);
const steps = sqlite.prepare('SELECT * FROM steps WHERE entry_id IN (SELECT id FROM entries WHERE guest_id = ?) ORDER BY id').all(guestId);
const echoes = sqlite.prepare('SELECT * FROM echo_cache WHERE guest_id = ?').all(guestId);
const blueprints = sqlite.prepare('SELECT * FROM blueprints WHERE entry_id IN (SELECT id FROM entries WHERE guest_id = ?)').all(guestId);
sqlite.close();

const client = new pg.Client(postgresConnectionOptions(connectionString));
const insertRows = async (table, rows, columns) => {
  for (const row of rows) {
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(',');
    await client.query(`INSERT INTO public.${table} (${columns.join(',')}) VALUES (${placeholders})`, columns.map((column) => row[column]));
  }
};

await client.connect();
try {
  await client.query('BEGIN');
  const account = await client.query('SELECT id, email FROM auth.users WHERE lower(email) = lower($1)', [email]);
  if (account.rowCount !== 1) throw new Error('Register the Supabase account first; exactly one matching auth.users row is required.');
  const userId = account.rows[0].id;
  const canonical = await client.query('SELECT id, (SELECT COUNT(*) FROM public.entries e WHERE e.guest_id = g.id)::int AS entries FROM public.guests g WHERE account_id = $1', [userId]);
  if (canonical.rowCount && canonical.rows[0].entries > 0) throw new Error('The target account already has entries. Export/merge them explicitly rather than overwriting.');
  if (canonical.rowCount) await client.query('DELETE FROM public.guests WHERE id = $1', [canonical.rows[0].id]);
  const collision = await client.query('SELECT 1 FROM public.guests WHERE id = $1', [guestId]);
  if (collision.rowCount) throw new Error('This SQLite guest has already been imported.');

  const now = new Date().toISOString();
  await client.query('INSERT INTO public.profiles (user_id, ai_consent, created_at, updated_at) VALUES ($1, false, $2, $2) ON CONFLICT (user_id) DO NOTHING', [userId, now]);
  await client.query('INSERT INTO public.guests (id, account_id, created_at, tz) VALUES ($1, $2, $3, $4)', [selected.id, userId, selected.created_at, selected.tz]);
  await insertRows('entries', entries, ['id', 'guest_id', 'no', 'client_token', 'title', 'description', 'url', 'why', 'next_action', 'created_at', 'updated_at', 'return_on', 'status', 'status_at', 'postponements']);
  await insertRows('events', events, ['id', 'guest_id', 'entry_id', 'kind', 'text', 'at']);
  await insertRows('steps', steps, ['id', 'entry_id', 'text', 'origin', 'created_at']);
  await insertRows('letters', letters, ['id', 'guest_id', 'entry_id', 'cycle', 'created_at', 'source', 'model', 'sent_to_ai', 'body', 'entry_title', 'decision', 'decided_at']);
  await insertRows('echo_cache', echoes, ['guest_id', 'fingerprint', 'result', 'created_at']);
  await insertRows('blueprints', blueprints, ['entry_id', 'fingerprint', 'result', 'created_at']);
  await client.query("SELECT setval(pg_get_serial_sequence('public.events','id'), GREATEST(COALESCE((SELECT MAX(id) FROM public.events), 1), 1), true)");
  await client.query("SELECT setval(pg_get_serial_sequence('public.steps','id'), GREATEST(COALESCE((SELECT MAX(id) FROM public.steps), 1), 1), true)");

  const verification = await client.query('SELECT COUNT(*)::int AS entries FROM public.entries WHERE guest_id = $1', [guestId]);
  if (verification.rows[0].entries !== entries.length) throw new Error('Entry-count verification failed; import rolled back.');
  await client.query('COMMIT');
  console.log(`Imported ${entries.length} entries, ${events.length} events, ${steps.length} steps and ${letters.length} letters into ${email}.`);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
