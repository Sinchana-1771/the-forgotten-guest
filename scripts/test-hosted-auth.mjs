// Hosted smoke test. Requires TEST_BASE_URL and two verified test account credentials.
// Optional REGISTER_TEST_ACCOUNTS=true registers them first; CLEANUP_TEST_ACCOUNTS=true deletes them afterward.
const base = String(process.env.TEST_BASE_URL || '').replace(/\/$/, '');
const credentials = [
  { email: process.env.TEST_ACCOUNT_A_EMAIL, password: process.env.TEST_ACCOUNT_A_PASSWORD },
  { email: process.env.TEST_ACCOUNT_B_EMAIL, password: process.env.TEST_ACCOUNT_B_PASSWORD },
];
if (!base || credentials.some((item) => !item.email || !item.password)) throw new Error('Set TEST_BASE_URL and both TEST_ACCOUNT_A/B email and password values.');

class BrowserSession {
  cookies = new Map();
  async request(method, path, body) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'forgotten-guest',
        'x-guest-tz': 'UTC',
        ...(this.cookies.size ? { cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ') } : {}),
      },
      body: method === 'GET' ? undefined : JSON.stringify(body || {}),
    });
    const setCookies = response.headers.getSetCookie?.() || (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : []);
    for (const value of setCookies) {
      const [pair] = value.split(';');
      const split = pair.indexOf('=');
      const name = pair.slice(0, split);
      const cookieValue = pair.slice(split + 1);
      if (cookieValue) this.cookies.set(name, cookieValue); else this.cookies.delete(name);
    }
    const data = await response.json().catch(() => ({}));
    return { status: response.status, ok: response.ok, data };
  }
}

const checks = [];
const check = (name, condition, detail = '') => {
  checks.push(Boolean(condition));
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};
const [a, b] = [new BrowserSession(), new BrowserSession()];
if (process.env.REGISTER_TEST_ACCOUNTS === 'true') {
  for (const [index, session] of [a, b].entries()) {
    const result = await session.request('POST', '/api/auth/register', credentials[index]);
    check(`account ${index + 1} registration accepted`, result.ok, JSON.stringify(result.data));
    if (result.data.needsVerification) throw new Error(`Verify ${credentials[index].email}, then rerun without REGISTER_TEST_ACCOUNTS.`);
  }
}
for (const [index, session] of [a, b].entries()) {
  const login = await session.request('POST', '/api/auth/login', credentials[index]);
  check(`account ${index + 1} logs in`, login.ok, JSON.stringify(login.data));
}
const sessionInfo = await a.request('GET', '/api/session');
const today = sessionInfo.data.today;
const title = `Hosted isolation check ${Date.now()}`;
const created = await a.request('POST', '/api/entries', { title, description: 'Created by account A only.', returnOn: today, clientToken: crypto.randomUUID() });
check('account A creates an intention', created.ok && created.data.entry?.title === title, JSON.stringify(created.data));
const entryId = created.data.entry?.id;
await a.request('POST', '/api/auth/logout');
const loggedOut = await a.request('GET', '/api/entries');
check('logged-out account cannot read records', loggedOut.status === 401 && loggedOut.data.authRequired === true, JSON.stringify(loggedOut.data));
const relogin = await a.request('POST', '/api/auth/login', credentials[0]);
const persisted = await a.request('GET', '/api/entries');
check('record persists after logout and login', relogin.ok && persisted.data.entries?.some((entry) => entry.id === entryId), JSON.stringify(persisted.data));
const otherEntries = await b.request('GET', '/api/entries');
check('account B cannot list account A data', otherEntries.ok && !otherEntries.data.entries?.some((entry) => entry.id === entryId));
const crossEdit = await b.request('PATCH', `/api/entries/${entryId}`, { title: 'Forbidden edit' });
check('account B cannot mutate account A data', crossEdit.status === 404, JSON.stringify(crossEdit.data));
await a.request('PATCH', '/api/account/ai-consent', { allowed: false });
const letter = await a.request('GET', '/api/letters/active');
check('AI-disabled account still receives record fallback', letter.ok && (!letter.data.letter || letter.data.letter.source === 'record'), JSON.stringify(letter.data));

if (process.env.CLEANUP_TEST_ACCOUNTS === 'true') {
  for (const [index, session] of [a, b].entries()) {
    const deleted = await session.request('DELETE', '/api/account', { password: credentials[index].password, confirm: 'delete my account' });
    check(`account ${index + 1} cleanup`, deleted.ok, JSON.stringify(deleted.data));
  }
}
const passed = checks.filter(Boolean).length;
console.log(`\n${passed}/${checks.length} hosted account checks passed`);
if (passed !== checks.length) process.exitCode = 1;
