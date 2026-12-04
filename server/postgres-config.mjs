const SSL_QUERY_KEYS = ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat'];

const normalisePem = (value) => {
  const pem = String(value || '').trim().replace(/\\n/g, '\n');
  if (!pem.includes('-----BEGIN CERTIFICATE-----') || !pem.includes('-----END CERTIFICATE-----')) {
    throw new Error('SUPABASE_DB_CA must contain the PEM certificate downloaded from Supabase Database Settings.');
  }
  return pem;
};

/** Builds pg options without allowing URL query parameters to replace the verified TLS settings. */
export function postgresConnectionOptions(connectionString) {
  if (!connectionString) throw new Error('A PostgreSQL connection string is required.');
  const url = new URL(connectionString);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]' || url.hostname === '::1';
  if (local) return { connectionString };

  const ca = normalisePem(process.env.SUPABASE_DB_CA);
  for (const key of SSL_QUERY_KEYS) url.searchParams.delete(key);
  return {
    connectionString: url.toString(),
    ssl: {
      ca,
      rejectUnauthorized: true,
    },
  };
}