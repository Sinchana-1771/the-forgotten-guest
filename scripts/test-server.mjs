// Tests the hotel's server rules directly over HTTP: validation, the return-date floor, the four
// decisions, one-letter-at-a-time, grounded AI output (with a deterministic mock), connections,
// deletion and guest isolation. Starts its own server on a scratch database.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

const results = [];
const check = (name, ok, extra = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !extra ? '' : '  ' + extra}`);
};

function startServer(port, env = {}) {
  const db = `data/test-${port}.db`;
  rmSync(db, { force: true });
  const p = spawn('node', ['server/index.mjs'], { env: { ...process.env, PORT: String(port), HOTEL_DB: db, AI_PROVIDER: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((res, rej) => {
    const stop = () => new Promise((done) => { p.removeAllListeners('exit'); p.once('exit', () => { for (const f of [db, db + '-wal', db + '-shm']) { try { rmSync(f, { force: true }); } catch { /* scratch file; harmless */ } } done(); }); p.kill(); });
    p.stdout.on('data', (d) => /records are open/.test(String(d)) && res({ stop }));
    p.stderr.on('data', (d) => process.env.DEBUG_SERVER && process.stderr.write(d));
    p.on('exit', (c) => rej(new Error('server exited ' + c)));
  });
}

function client(port) {
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(`http://localhost:${port}${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-requested-with': 'forgotten-guest', 'x-guest-tz': 'Europe/London', ...(cookie ? { cookie } : {}), ...headers },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ...j };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), patch: (p, b) => call('PATCH', p, b), del: (p, b) => call('DELETE', p, b), raw: call };
}

const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/* ====================================================== plain server (no AI) */
let S = await startServer(8791);
try {
  const g = client(8791);
  const { today, ai, rules } = await g.get('/api/session');
  check('no assistant configured => honest status', ai.available === false);
  check('requests without the hotel header are refused', (await g.raw('POST', '/api/entries', { title: 'x' }, { 'x-requested-with': '' })).status === 403);

  // Validation
  let r = await g.post('/api/entries', { title: '', description: 'x' });
  check('title required', r.status === 400 && r.errors?.title);
  r = await g.post('/api/entries', { title: 'T', url: 'javascript:alert(1)' });
  check('script URLs are refused', r.status === 400 && r.errors?.url);
  r = await g.post('/api/entries', { title: 'T', url: 'not a url' });
  check('malformed URLs are refused', r.status === 400 && r.errors?.url);
  r = await g.post('/api/entries', { title: 'T', returnOn: addDays(today, -1) });
  check('past dates are refused', r.status === 400 && r.errors?.returnOn);
  r = await g.post('/api/entries', { title: 'T', returnOn: '2026-02-30' });
  check('impossible dates are refused', r.status === 400 && r.errors?.returnOn);
  r = await g.post('/api/entries', { title: 'T', returnOn: addDays(today, 365 * 6) });
  check('dates beyond five years are refused', r.status === 400 && r.errors?.returnOn);

  // Create, idempotency, optional fields
  r = await g.post('/api/entries', { clientToken: 'tok1', title: 'Learn the cello', description: 'Start with Bach suite one.', url: 'cellolessons.example/start', why: 'I loved the sound of it.', next: 'Rent an instrument.', returnOn: today });
  const A = r.entry;
  check('entry created with id, number, https link', r.status === 200 && A.id && A.no === 1 && A.url === 'https://cellolessons.example/start');
  const dup = await g.post('/api/entries', { clientToken: 'tok1', title: 'Learn the cello', returnOn: today });
  check('duplicate submission returns the same entry', dup.duplicate && dup.entry.id === A.id && (await g.get('/api/entries')).entries.length === 1);
  r = await g.post('/api/entries', { title: 'Just a title' });
  check('optional fields are optional; default return date is a week out', r.status === 200 && r.entry.returnOn === addDays(today, 7));
  const B = r.entry;

  // Scheduling floor, one letter at a time
  r = await g.get('/api/letters/active');
  check('only the due entry has a letter, and it is the only active one', r.letter?.entryId === A.id && r.waiting === 0);
  check('letter without an assistant is written from the record and says so', r.letter.source === 'record' && r.letter.paragraphs.some((p) => p.quote === 'I loved the sound of it.'));
  const L1 = r.letter;
  check('the same letter is returned until it is answered', (await g.get('/api/letters/active')).letter.id === L1.id);
  r = await g.post(`/api/entries/${B.id}/decision`, { decision: 'continue' });
  check('Continue before the return date is refused (hard floor)', r.status === 400);
  r = await g.post(`/api/entries/${B.id}/decision`, { decision: 'return_later' });
  check('Return Later before the return date is refused', r.status === 400);

  // Editing does not change status or date
  r = await g.patch(`/api/entries/${A.id}`, { title: 'Learn the cello properly', why: 'I loved the sound of it.' });
  check('editing keeps status and return date', r.entry.status === 'waiting' && r.entry.returnOn === today && r.entry.title === 'Learn the cello properly');
  r = await g.patch(`/api/entries/${A.id}`, { returnOn: addDays(today, -2) });
  check('editing the return date to the past is refused', r.status === 400);

  // No priority boost from deferring
  const C = (await g.post('/api/entries', { title: 'Garden shed plans', returnOn: today })).entry;
  let act = await g.get('/api/letters/active');
  check('with two due, the earlier-entrusted comes first and the other waits', act.letter.entryId === A.id && act.waiting === 1);
  r = await g.post(`/api/entries/${A.id}/decision`, { decision: 'return_later' });
  check('Return Later moves the date a week on', r.entry.returnOn === addDays(today, rules.postponeDays) && r.entry.postponements === 1);
  act = await g.get('/api/letters/active');
  check('a deferred entry gets no priority: the next due one is served', act.letter.entryId === C.id);
  const hist = (await g.get('/api/letters')).letters;
  check('the answered letter is kept as a dated artifact', hist.length === 1 && hist[0].decision === 'return_later');
  r = await g.del(`/api/letters/${act.letter.id}`);
  check('an unanswered letter cannot be removed', r.status === 400);
  r = await g.del(`/api/letters/${hist[0].id}`);
  check('an answered letter can be removed', r.removed && (await g.get('/api/letters')).letters.length === 0);

  // Postponement cap
  let e = C;
  let last;
  for (let i = 0; i < rules.maxPostponements; i++) {
    await g.patch(`/api/entries/${C.id}`, { returnOn: today }); // the guest names a nearer date
    last = await g.post(`/api/entries/${C.id}/decision`, { decision: 'return_later' });
  }
  await g.patch(`/api/entries/${C.id}`, { returnOn: today });
  last = await g.post(`/api/entries/${C.id}/decision`, { decision: 'return_later' });
  check(`Return Later stops after ${rules.maxPostponements} deferrals`, last.status === 400);

  // Decisions and ledger
  r = await g.post(`/api/entries/${C.id}/decision`, { decision: 'archive' });
  check('Archive sets the state', r.entry.status === 'archived');
  r = await g.post(`/api/entries/${A.id}/decision`, { decision: 'continue' });
  check('Continue is refused when its return date has not arrived again', r.status === 400);
  await g.patch(`/api/entries/${A.id}`, { returnOn: today });
  r = await g.post(`/api/entries/${A.id}/decision`, { decision: 'continue' });
  check('Continue moves it to the workshop state', r.entry.status === 'continuing');
  r = await g.post(`/api/entries/${B.id}/decision`, { decision: 'release', note: 'Thank you.' });
  check('Release records the parting word', r.entry.status === 'released' && r.entry.history.some((h) => h.kind === 'released' && h.text === 'Thank you.'));
  const ledger = (await g.get('/api/ledger')).records;
  check('the ledger records archive and release, with recoverability, and no completion', ledger.some((x) => x.decision === 'released' && x.recoverable) && ledger.some((x) => x.decision === 'archived') && !ledger.some((x) => /complet/.test(x.decision)));

  // Recovery
  r = await g.post(`/api/entries/${B.id}/recover`);
  check('recovery returns it to waiting with a date a week away and no deferrals', r.entry.status === 'waiting' && r.entry.returnOn === addDays(today, 7) && r.entry.postponements === 0);
  r = await g.post(`/api/entries/${B.id}/recover`);
  check('a waiting entry cannot be "recovered"', r.status === 400);

  // Notes, next action, steps
  r = await g.post(`/api/entries/${A.id}/notes`, { kind: 'progress', text: 'Found a teacher.' });
  check('progress notes are kept in the history', r.entry.history.some((h) => h.kind === 'progress'));
  r = await g.post(`/api/entries/${A.id}/next-action`, { text: 'Book a lesson' });
  check('next action updates', r.entry.next === 'Book a lesson');
  r = await g.post(`/api/entries/${A.id}/steps`, { text: 'Email the teacher' });
  check('steps are kept', r.entry.steps.length === 1 && r.entry.steps[0].origin === 'guest');
  r = await g.del(`/api/entries/${A.id}/steps/${r.entry.steps[0].id}`);
  check('steps can be removed', r.entry.steps.length === 0);

  // Echo: quiet with insufficient data
  let echo = await g.get('/api/echo');
  check('few entries: the echo chamber stays quiet', echo.groups.length === 0);

  // Deletion
  r = await g.del(`/api/entries/${A.id}`, { confirm: 'erase' });
  check('an active entry cannot be erased directly', r.status === 400);
  await g.post(`/api/entries/${A.id}/decision`, { decision: 'archive' });
  r = await g.del(`/api/entries/${A.id}`, {});
  check('erasure needs explicit confirmation', r.status === 400);
  r = await g.del(`/api/entries/${A.id}`, { confirm: 'erase' });
  const exp = await g.get('/api/export');
  check('permanent erasure removes the entry, its history and its letters', r.erased && !exp.entries.some((x) => x.id === A.id) && !exp.letters.some((l) => l.entryId === A.id));
  const led = (await g.get('/api/ledger')).records;
  check('erased entries leave no trace in the ledger', !led.some((x) => x.entryId === A.id));

  // Guest isolation
  const other = client(8791);
  await other.get('/api/session');
  check('another guest sees none of it', (await other.get('/api/entries')).entries.length === 0);
  r = await other.patch(`/api/entries/${B.id}`, { title: 'hijack' });
  check('another guest cannot touch it', r.status === 404);

  r = await g.post('/api/erase-all', { confirm: 'erase everything' });
  check('erase-all clears the guest', r.erased);
} finally {
  await S.stop();
}

/* ==================================================== echo (text analysis) */
S = await startServer(8792);
try {
  const g = client(8792);
  const { today } = await g.get('/api/session');
  const mk = (title, extra = {}) => g.post('/api/entries', { title, returnOn: addDays(today, 30), ...extra }).then((r) => r.entry);
  await mk('Interactive 3D website', { description: 'A virtual museum you can walk through in the browser.' });
  await mk('Three.js tutorial', { description: 'Learn to build a virtual museum with Three.js and the browser.' });
  await mk('Sourdough starter', { description: 'Bake bread on Sundays.' });
  let echo = await g.get('/api/echo');
  const grp = echo.groups[0];
  check('entries sharing several distinctive words are connected', echo.groups.length === 1 && grp.entryIds.length === 2 && grp.strength);
  const entries = (await g.get('/api/entries')).entries;
  const text = (id) => { const e = entries.find((x) => x.id === id); return [e.title, e.description, e.why, e.next, e.url].join('\n').toLowerCase(); };
  check('every connection quotes the entries verbatim', grp.evidence.every((ev) => text(ev.entryId).includes(ev.quote.toLowerCase())));
  check('an unrelated entry is not pulled in', !grp.entryIds.includes(entries.find((x) => x.title === 'Sourdough starter').id));
  const one = await mk('Museum of lost umbrellas');
  echo = await g.get('/api/echo');
  check('a single shared word is not enough to claim a connection', !echo.groups.some((x) => x.entryIds.includes(one.id) && x.entryIds.length === 2 && x.shared?.length < 2));
  await g.post(`/api/entries/${(await g.get('/api/entries')).entries[1].id}/decision`, { decision: 'release' });
  echo = await g.get('/api/echo');
  check('released entries are never used', echo.groups.length === 0 || echo.groups.every((x) => x.entryIds.every((id) => id !== entries[1].id)));
  const reasons = await g.get('/api/reasons');
  check('reasons stay ungrouped until there is enough recorded', reasons.enough === false && reasons.groups.length === 0);
} finally {
  await S.stop();
}

/* ================================================= grounded AI (mock model) */
for (const [port, bad] of [[8793, false], [8794, true]]) {
  S = await startServer(port, { AI_PROVIDER: 'mock', AI_MOCK_BAD: bad ? '1' : '' });
  try {
    const g = client(port);
    const { today, ai } = await g.get('/api/session');
    check(`[${bad ? 'lying' : 'honest'} model] assistant reported available`, ai.available);
    const a = (await g.post('/api/entries', { title: 'Learn the cello', description: 'Start with Bach suite one.', why: 'I loved the sound of it.', next: 'Rent an instrument.', returnOn: today })).entry;
    const b = (await g.post('/api/entries', { title: 'Cello repair notes', description: 'Notes on cello maintenance and strings.', why: 'Strings break.', returnOn: addDays(today, 3) })).entry;
    const act = await g.get('/api/letters/active');
    if (!bad) {
      check('verified assistant letter is accepted and labelled', act.letter.source === 'assistant' && act.letter.paragraphs.some((p) => p.quote === 'I loved the sound of it.'));
    } else {
      check('an unverifiable quotation is discarded and the record letter used', act.letter.source === 'record' && act.letter.paragraphs.every((p) => !/childhood/.test(JSON.stringify(p))));
    }
    check('a letter is delivered either way (AI never blocks access)', !!act.letter && act.letter.paragraphs.length > 2);
    await g.post(`/api/entries/${a.id}/decision`, { decision: 'continue' });
    const bp = await g.post(`/api/entries/${a.id}/blueprint`, {});
    if (!bad) check('blueprint suggestions quote the saved words and are labelled possible', bp.available && bp.suggestions.length === 1 && 'Start with Bach suite one.'.includes(bp.suggestions[0].quote));
    else check('blueprint suggestions with an invented quote are dropped', bp.available && bp.suggestions.length === 0);
    const echo = await g.get('/api/echo');
    check(bad ? 'unverified echo groups are dropped (falls back to text analysis)' : 'echo themes keep verified evidence', bad ? echo.source !== 'assistant' : echo.groups.every((x) => x.evidence.length >= 2));
  } finally {
    await S.stop();
  }
}

console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
