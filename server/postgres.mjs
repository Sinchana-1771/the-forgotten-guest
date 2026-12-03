import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

const { Pool, types } = pg;
types.setTypeParser(20, (value) => Number(value)); // count()/bigint values used by existing rules

let instance;
const current = new AsyncLocalStorage();

export const postgresConfigured = () => Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);

function getPool() {
  if (instance) return instance;
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required for PostgreSQL persistence.');
  instance = new Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_SIZE || 5),
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000,
    ssl: /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : { rejectUnauthorized: false },
  });
  instance.on('error', (error) => console.error('PostgreSQL pool error:', error));
  return instance;
}

const pgSql = (sql) => {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
};

async function query(sql, args = []) {
  const client = current.getStore();
  return (client || getPool()).query(pgSql(sql), args);
}

export const db = {
  prepare(sql) {
    return {
      async get(...args) {
        const result = await query(sql, args);
        return result.rows[0] || undefined;
      },
      async all(...args) {
        const result = await query(sql, args);
        return result.rows;
      },
      async run(...args) {
        const result = await query(sql, args);
        return { changes: result.rowCount || 0 };
      },
    };
  },
};

/**
 * Runs one request as Supabase's restricted `authenticated` role. The verified user id is
 * transaction-local, so it cannot leak when the pooled connection is reused.
 */
export async function withUser(userId, fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE authenticated');
    await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
    const result = await current.run(client, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Admin access is reserved for migrations and account lifecycle, never normal data routes. */
export async function withAdmin(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await current.run(client, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Existing route-level transactions are nested inside the request transaction. */
export async function tx(fn) {
  return fn();
}

export async function closePostgres() {
  if (!instance) return;
  const pool = instance;
  instance = undefined;
  await pool.end();
}
