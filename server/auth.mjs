import { createClient } from '@supabase/supabase-js';

const ACCESS_COOKIE = 'fg_access';
const REFRESH_COOKIE = 'fg_refresh';
let adminClient;

const env = () => ({
  url: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  anon: process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
  service: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
});

export const authConfigured = () => {
  const value = env();
  return Boolean(value.url && value.anon);
};

function client() {
  const value = env();
  if (!value.url || !value.anon) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are required.');
  return createClient(value.url, value.anon, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

function admin() {
  if (adminClient) return adminClient;
  const value = env();
  if (!value.url || !value.service) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for account deletion.');
  adminClient = createClient(value.url, value.service, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return adminClient;
}

export const parseCookies = (req) => Object.fromEntries(
  (req.headers.cookie || '')
    .split(/;\s*/)
    .filter(Boolean)
    .map((item) => {
      const split = item.indexOf('=');
      return [item.slice(0, split), decodeURIComponent(item.slice(split + 1))];
    }),
);

const secure = (req) => process.env.VERCEL === '1' || req.headers['x-forwarded-proto'] === 'https';
const cookie = (name, value, maxAge, req) => `${name}=${encodeURIComponent(value)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure(req) ? '; Secure' : ''}`;

function setCookies(req, res, session) {
  const accessAge = Math.max(60, Number(session.expires_in || 3600));
  res.setHeader('set-cookie', [
    cookie(ACCESS_COOKIE, session.access_token, accessAge, req),
    cookie(REFRESH_COOKIE, session.refresh_token, 60 * 60 * 24 * 30, req),
  ]);
}

export function clearAuthCookies(req, res) {
  res.setHeader('set-cookie', [cookie(ACCESS_COOKIE, '', 0, req), cookie(REFRESH_COOKIE, '', 0, req)]);
}

/** Verifies the access token with Supabase and refreshes it once when needed. */
export async function accountFor(req, res) {
  if (!authConfigured()) return null;
  const values = parseCookies(req);
  let accessToken = values[ACCESS_COOKIE];
  const refreshToken = values[REFRESH_COOKIE];
  if (accessToken) {
    const { data, error } = await client().auth.getUser(accessToken);
    if (!error && data.user) return { user: data.user, accessToken };
  }
  if (!refreshToken) return null;
  const { data, error } = await client().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.user || !data.session) {
    clearAuthCookies(req, res);
    return null;
  }
  setCookies(req, res, data.session);
  accessToken = data.session.access_token;
  return { user: data.user, accessToken };
}

export async function register(req, res, email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) throw new Error('Enter a valid email address.');
  if (String(password || '').length < 8) throw new Error('Use at least eight characters for the password.');
  const { data, error } = await client().auth.signUp({ email: cleanEmail, password: String(password) });
  if (error) throw new Error(error.message);
  if (data.session) setCookies(req, res, data.session);
  const identities = Array.isArray(data.user?.identities) ? data.user.identities : [];
  const duplicate = Boolean(data.user && !data.session && identities.length === 0);
  return {
    user: duplicate ? null : data.user,
    session: Boolean(data.session),
    needsVerification: Boolean(data.user && !data.session && !duplicate),
    registrationPending: Boolean(data.user && !data.session),
  };
}

export async function login(req, res, email, password) {
  const { data, error } = await client().auth.signInWithPassword({ email: String(email || '').trim().toLowerCase(), password: String(password || '') });
  if (error || !data.user || !data.session) throw new Error('The email or password was not accepted.');
  setCookies(req, res, data.session);
  return { user: data.user };
}

export async function verifyPassword(email, password) {
  const { data, error } = await client().auth.signInWithPassword({ email: String(email || '').trim().toLowerCase(), password: String(password || '') });
  return !error && Boolean(data.user);
}

export async function logout(req, res) {
  const values = parseCookies(req);
  const accessToken = values[ACCESS_COOKIE];
  if (accessToken) await admin().auth.admin.signOut(accessToken, 'local').catch(() => undefined);
  clearAuthCookies(req, res);
}

export async function deleteAccount(userId) {
  const { error } = await admin().auth.admin.deleteUser(userId);
  if (error) throw new Error(error.message);
}
