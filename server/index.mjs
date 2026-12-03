import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

if (existsSync('.env')) process.loadEnvFile('.env');

const { db, tx } = await import('./db.mjs');
const L = await import('./logic.mjs');
const AI = await import('./ai.mjs');

const PORT = Number(process.env.PORT || 8787);
const COOKIE = 'fg_guest';
const DIST = resolve('dist');

/* ---------------------------------------------------------------- helpers */

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
const bad = (message, errors) => new HttpError(400, message, errors ? { errors } : {});
const nowIso = () => new Date().toISOString();

const send = (res, status, data, headers = {}) => {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(body);
};

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 256 * 1024) throw new HttpError(413, 'That is too much to carry at once.');
    chunks.push(c);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw bad('The request was not understood.');
  }
}

const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => [c.slice(0, c.indexOf('=')), decodeURIComponent(c.slice(c.indexOf('=') + 1))]));

/** The guest is an anonymous, server-issued identity held in an httpOnly cookie. No account is needed. */
function guestFor(req, res) {
  let id = cookies(req)[COOKIE];
  const tzHeader = String(req.headers['x-guest-tz'] || '');
  const tz = (() => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tzHeader });
      return tzHeader || 'UTC';
    } catch {
      return 'UTC';
    }
  })();
  let row = id && /^[a-f0-9]{48}$/.test(id) ? db.prepare('SELECT * FROM guests WHERE id = ?').get(id) : null;
  if (!row) {
    id = randomBytes(24).toString('hex');
    db.prepare('INSERT INTO guests (id, created_at, tz) VALUES (?, ?, ?)').run(id, nowIso(), tz);
    row = { id, tz };
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('set-cookie', `${COOKIE}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 400}${secure}`);
  } else if (row.tz !== tz && tzHeader) {
    db.prepare('UPDATE guests SET tz = ? WHERE id = ?').run(tz, row.id);
    row.tz = tz;
  }
  return { id: row.id, tz: row.tz, today: L.todayIn(row.tz) };
}

const rate = new Map();
function limit(guestId, key, perMinute) {
  const k = `${guestId}:${key}`;
  const now = Date.now();
  const hits = (rate.get(k) || []).filter((t) => now - t < 60_000);
  if (hits.length >= perMinute) throw new HttpError(429, 'The hotel needs a moment. Please try again shortly.');
  hits.push(now);
  rate.set(k, hits);
}

/* ------------------------------------------------------------- entry I/O */

function loadEntries(guest, where = '', args = []) {
  const rows = db.prepare(`SELECT * FROM entries WHERE guest_id = ? ${where} ORDER BY no`).all(guest.id, ...args);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const ph = ids.map(() => '?').join(',');
  const events = db.prepare(`SELECT id, entry_id, kind, text, at FROM events WHERE entry_id IN (${ph}) ORDER BY id`).all(...ids);
  const steps = db.prepare(`SELECT id, entry_id, text, origin FROM steps WHERE entry_id IN (${ph}) ORDER BY id`).all(...ids);
  const evBy = new Map();
  const stBy = new Map();
  for (const ev of events) (evBy.get(ev.entry_id) || evBy.set(ev.entry_id, []).get(ev.entry_id)).push({ at: ev.at, kind: ev.kind, text: ev.text ?? undefined });
  for (const s of steps) (stBy.get(s.entry_id) || stBy.set(s.entry_id, []).get(s.entry_id)).push({ id: s.id, text: s.text, origin: s.origin });
  return rows.map((r) => toApi(r, guest, evBy.get(r.id) || [], stBy.get(r.id) || []));
}

function toApi(r, guest, history, steps) {
  const created = r.created_at.slice(0, 10);
  const due = L.isDue(r, guest.today);
  return {
    id: r.id,
    no: r.no,
    title: r.title,
    description: r.description,
    url: r.url,
    why: r.why,
    next: r.next_action,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    returnOn: r.return_on,
    status: r.status,
    statusAt: r.status_at,
    postponements: r.postponements,
    canPostpone: L.canPostpone(r),
    due,
    daysWaiting: Math.max(0, L.daysBetween(L.todayIn(guest.tz, new Date(r.created_at)) || created, guest.today)),
    daysUntilReturn: L.daysBetween(guest.today, r.return_on),
    steps,
    history,
  };
}

function ownEntry(guest, id) {
  const row = db.prepare('SELECT * FROM entries WHERE id = ? AND guest_id = ?').get(String(id), guest.id);
  if (!row) throw new HttpError(404, 'The hotel has no record of that entry.');
  return row;
}

const addEvent = (guest, entryId, kind, text) => db.prepare('INSERT INTO events (guest_id, entry_id, kind, text, at) VALUES (?, ?, ?, ?, ?)').run(guest.id, entryId, kind, text ?? null, nowIso());
const touch = (id) => db.prepare('UPDATE entries SET updated_at = ? WHERE id = ?').run(nowIso(), id);
const one = (guest, id) => loadEntries(guest, 'AND id = ?', [id])[0];

/* --------------------------------------------------------------- routes */

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler });

route('GET', '/api/session', (ctx) => ({
  today: ctx.guest.today,
  tz: ctx.guest.tz,
  ai: (({ available, provider }) => ({ available, provider }))(AI.aiStatus()),
  rules: { maxPostponements: L.MAX_POSTPONEMENTS, postponeDays: L.POSTPONE_DAYS },
}));

route('GET', '/api/entries', (ctx) => ({ today: ctx.guest.today, entries: loadEntries(ctx.guest) }));

route('POST', '/api/entries', (ctx) => {
  const { guest, body } = ctx;
  const v = L.validateEntry(body, guest.today);
  if (!v.ok) throw bad('Please check the highlighted fields.', v.errors);
  const token = typeof body.clientToken === 'string' ? body.clientToken.slice(0, 64) : null;
  if (token) {
    const dup = db.prepare('SELECT id FROM entries WHERE guest_id = ? AND client_token = ?').get(guest.id, token);
    if (dup) return { entry: one(guest, dup.id), duplicate: true };
  }
  const id = randomUUID();
  tx(() => {
    const no = (db.prepare('SELECT COALESCE(MAX(no), 0) AS n FROM entries WHERE guest_id = ?').get(guest.id).n || 0) + 1;
    const t = nowIso();
    db.prepare(
      `INSERT INTO entries (id, guest_id, no, client_token, title, description, url, why, next_action, created_at, updated_at, return_on, status, status_at, postponements)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, 0)`,
    ).run(id, guest.id, no, token, v.value.title, v.value.description, v.value.url, v.value.why, v.value.next, t, t, v.value.returnOn, t);
    addEvent(guest, id, 'checked-in');
  });
  return { entry: one(guest, id) };
});

route('PATCH', '/api/entries/:id', (ctx) => {
  const { guest, body, params } = ctx;
  const row = ownEntry(guest, params.id);
  const v = L.validateEntry(body, guest.today, { partial: true });
  if (!v.ok) throw bad('Please check the highlighted fields.', v.errors);
  const f = v.value;
  tx(() => {
    // Editing the words never changes status or scheduling. The return date moves only when the
    // guest names a different one, while the entry is waiting, and that is recorded.
    db.prepare('UPDATE entries SET title = ?, description = ?, url = ?, why = ?, next_action = ?, updated_at = ? WHERE id = ?').run(
      f.title ?? row.title, f.description ?? row.description, f.url ?? row.url, f.why ?? row.why, f.next ?? row.next_action, nowIso(), row.id,
    );
    addEvent(guest, row.id, 'edited');
    if (f.returnOn && f.returnOn !== row.return_on) {
      if (row.status !== 'waiting') throw bad('Only a waiting entry has a return date to change.', { returnOn: 'Only a waiting entry has a return date to change.' });
      db.prepare('UPDATE entries SET return_on = ? WHERE id = ?').run(f.returnOn, row.id);
      addEvent(guest, row.id, 'rescheduled', f.returnOn);
    }
  });
  return { entry: one(guest, row.id) };
});

route('POST', '/api/entries/:id/notes', (ctx) => {
  const { guest, body, params } = ctx;
  const row = ownEntry(guest, params.id);
  const kind = body.kind === 'progress' ? 'progress' : body.kind === 'reflection' ? 'reflection' : null;
  const text = String(body.text ?? '').trim();
  if (!kind || !text) throw bad('There is nothing to keep.');
  if (text.length > L.LIMITS.note) throw bad('That note is too long.');
  if (row.status === 'released') throw bad('Released entries are no longer kept up to date.');
  addEvent(guest, row.id, kind, text);
  touch(row.id);
  return { entry: one(guest, row.id) };
});

route('POST', '/api/entries/:id/next-action', (ctx) => {
  const { guest, body, params } = ctx;
  const row = ownEntry(guest, params.id);
  const text = String(body.text ?? '').trim();
  if (!text) throw bad('A next action cannot be blank.');
  if (text.length > L.LIMITS.next) throw bad('That is too long for a next action.');
  tx(() => {
    db.prepare('UPDATE entries SET next_action = ?, updated_at = ? WHERE id = ?').run(text, nowIso(), row.id);
    addEvent(guest, row.id, 'next-action', text);
  });
  return { entry: one(guest, row.id) };
});

route('POST', '/api/entries/:id/steps', (ctx) => {
  const { guest, body, params } = ctx;
  const row = ownEntry(guest, params.id);
  const text = String(body.text ?? '').trim();
  const origin = body.origin === 'suggestion' ? 'suggestion' : 'guest';
  if (!text || text.length > L.LIMITS.step) throw bad('A step needs a few words (up to 300 characters).');
  if ((db.prepare('SELECT COUNT(*) AS n FROM steps WHERE entry_id = ?').get(row.id).n || 0) >= 50) throw bad('That is plenty of steps for now.');
  db.prepare('INSERT INTO steps (entry_id, text, origin, created_at) VALUES (?, ?, ?, ?)').run(row.id, text, origin, nowIso());
  touch(row.id);
  return { entry: one(guest, row.id) };
});

route('DELETE', '/api/entries/:id/steps/:sid', (ctx) => {
  const row = ownEntry(ctx.guest, ctx.params.id);
  db.prepare('DELETE FROM steps WHERE id = ? AND entry_id = ?').run(Number(ctx.params.sid), row.id);
  return { entry: one(ctx.guest, row.id) };
});

/**
 * The four decisions. Continue and Return Later answer a letter, so they require the return
 * date to have arrived. Archive and Release may be chosen at any time, from the rooms made for them.
 */
route('POST', '/api/entries/:id/decision', (ctx) => {
  const { guest, body, params } = ctx;
  const row = ownEntry(guest, params.id);
  const decision = body.decision;
  const note = String(body.note ?? '').trim().slice(0, L.LIMITS.parting);
  const t = nowIso();
  tx(() => {
    if (decision === 'continue') {
      if (!L.isDue(row, guest.today)) throw bad('That entry has not yet reached its return date.');
      db.prepare("UPDATE entries SET status = 'continuing', status_at = ?, updated_at = ? WHERE id = ?").run(t, t, row.id);
      addEvent(guest, row.id, 'continued');
    } else if (decision === 'return_later') {
      if (!L.isDue(row, guest.today)) throw bad('That entry has not yet reached its return date.');
      if (!L.canPostpone(row)) throw bad(`It has already been held ${L.MAX_POSTPONEMENTS} times. Please choose another way.`);
      const next = L.addDays(guest.today, L.POSTPONE_DAYS);
      db.prepare('UPDATE entries SET return_on = ?, postponements = postponements + 1, updated_at = ? WHERE id = ?').run(next, t, row.id);
      addEvent(guest, row.id, 'returned-later', next);
    } else if (decision === 'archive' || decision === 'release') {
      if (row.status !== 'waiting' && row.status !== 'continuing') throw bad('That entry is already set aside.');
      const status = decision === 'archive' ? 'archived' : 'released';
      db.prepare('UPDATE entries SET status = ?, status_at = ?, updated_at = ? WHERE id = ?').run(status, t, t, row.id);
      addEvent(guest, row.id, status, decision === 'release' && note ? note : null);
    } else throw bad('Unknown decision.');
    // A decision answers the open letter, if there is one.
    db.prepare('UPDATE letters SET decision = ?, decided_at = ? WHERE entry_id = ? AND decision IS NULL').run(decision, t, row.id);
  });
  return { entry: one(guest, row.id) };
});

route('POST', '/api/entries/:id/recover', (ctx) => {
  const { guest, params } = ctx;
  const row = ownEntry(guest, params.id);
  if (row.status !== 'archived' && row.status !== 'released') throw bad('Only an archived or released entry can be recovered.');
  const t = nowIso();
  tx(() => {
    // Back to waiting with a fresh date a week away (never earlier than today), and no deferrals carried over.
    db.prepare("UPDATE entries SET status = 'waiting', status_at = ?, updated_at = ?, return_on = ?, postponements = 0 WHERE id = ?").run(t, t, L.addDays(guest.today, L.POSTPONE_DAYS), row.id);
    addEvent(guest, row.id, 'recovered');
  });
  return { entry: one(guest, row.id) };
});

route('DELETE', '/api/entries/:id', (ctx) => {
  const { guest, body, params } = ctx;
  const row = ownEntry(guest, params.id);
  if (body.confirm !== 'erase') throw bad('Permanent erasure needs your explicit confirmation.');
  if (row.status !== 'archived' && row.status !== 'released') throw bad('Only an archived or released entry can be erased. Archive or release it first.');
  db.prepare('DELETE FROM entries WHERE id = ?').run(row.id); // events, steps, letters, analyses cascade
  db.prepare('DELETE FROM echo_cache WHERE guest_id = ?').run(guest.id);
  return { erased: true };
});

/* ------------------------------------------------------------- letters */

function factsFor(row, guest, entry) {
  const notes = entry.history.filter((h) => (h.kind === 'reflection' || h.kind === 'progress') && h.text).map((h) => h.text);
  return {
    entrustedOn: L.formatDay(row.created_at.slice(0, 10)),
    returnOn: L.formatDay(row.return_on),
    daysWaiting: entry.daysWaiting,
    daysLate: Math.max(0, L.daysBetween(row.return_on, guest.today)),
    postponements: row.postponements,
    notes: notes.slice(-3),
    lastNote: notes.length ? notes[notes.length - 1] : '',
  };
}

const letterOut = (r) => ({
  id: r.id,
  entryId: r.entry_id,
  entryTitle: r.entry_title,
  createdAt: r.created_at,
  source: r.source,
  verified: r.source === 'assistant',
  decision: r.decision,
  decidedAt: r.decided_at,
  paragraphs: JSON.parse(r.body),
});

route('GET', '/api/letters/active', async (ctx) => {
  const { guest } = ctx;
  const due = db.prepare("SELECT * FROM entries WHERE guest_id = ? AND status = 'waiting' AND return_on <= ?").all(guest.id, guest.today).sort(L.letterOrder);
  if (!due.length) return { letter: null, waiting: 0 };
  const row = due[0];
  const existing = db.prepare('SELECT * FROM letters WHERE entry_id = ? AND cycle = ?').get(row.id, row.return_on);
  if (existing) return { letter: letterOut(existing), entry: one(guest, row.id), waiting: due.length - 1 };

  const entry = one(guest, row.id);
  const facts = factsFor(row, guest, entry);
  let paragraphs;
  let source = 'record';
  let model = null;
  let sent = 0;
  if (AI.aiStatus().available) {
    limit(guest.id, 'ai', 12);
    try {
      sent = 1;
      paragraphs = await AI.aiLetter(entry, facts);
      source = 'assistant';
      model = AI.aiStatus().model;
    } catch (e) {
      console.warn('letter: assistant output discarded:', e.message);
      paragraphs = null;
    }
  }
  if (!paragraphs) paragraphs = L.recordLetter({ title: row.title, description: row.description, why: row.why, next: row.next_action, url: row.url, postponements: row.postponements }, facts);
  paragraphs = [...paragraphs, { text: 'We have kept it as you left it. What would you like us to do?' }];
  const id = randomUUID();
  try {
    db.prepare('INSERT INTO letters (id, guest_id, entry_id, cycle, created_at, source, model, sent_to_ai, body, entry_title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, guest.id, row.id, row.return_on, nowIso(), source, model, sent, JSON.stringify(paragraphs), row.title);
  } catch {
    // A concurrent request wrote it first: serve that one.
  }
  const saved = db.prepare('SELECT * FROM letters WHERE entry_id = ? AND cycle = ?').get(row.id, row.return_on);
  return { letter: letterOut(saved), entry, waiting: due.length - 1 };
});

route('GET', '/api/letters', (ctx) => ({ letters: db.prepare('SELECT * FROM letters WHERE guest_id = ? AND decision IS NOT NULL ORDER BY created_at DESC').all(ctx.guest.id).map(letterOut) }));

route('DELETE', '/api/letters/:id', (ctx) => {
  const r = db.prepare('SELECT * FROM letters WHERE id = ? AND guest_id = ?').get(ctx.params.id, ctx.guest.id);
  if (!r) throw new HttpError(404, 'No such letter.');
  if (!r.decision) throw bad('A letter awaiting your answer cannot be removed. Answer it first.');
  db.prepare('DELETE FROM letters WHERE id = ?').run(r.id);
  return { removed: true };
});

/* ---------------------------------------------------------------- echoes */

const fingerprint = (entries) => createHash('sha1').update(entries.map((e) => `${e.id}:${e.updatedAt}:${e.status}`).join('|')).digest('hex');

route('GET', '/api/echo', async (ctx) => {
  const { guest } = ctx;
  // Released entries are never used. Archived ones may be: they are only set aside.
  const entries = loadEntries(guest, "AND status != 'released'");
  const ai = AI.aiStatus();
  if (entries.length < 2) return { enough: false, entryCount: entries.length, groups: [], source: 'none', ai: ai.available };
  const fp = `${fingerprint(entries)}:${ai.available ? ai.provider : 'text'}`;
  const cached = db.prepare('SELECT * FROM echo_cache WHERE guest_id = ?').get(guest.id);
  if (cached && cached.fingerprint === fp) return { ...JSON.parse(cached.result), cached: true };

  const asRows = entries.map((e) => ({ id: e.id, title: e.title, description: e.description, why: e.why, next_action: e.next, url: e.url }));
  const lexical = L.lexicalGroups(asRows).map((g) => ({ ...g, explanation: g.hosts.length ? `They point to the same website: ${g.hosts.join(', ')}.` : `Their words overlap: ${g.shared.join(', ')}.` }));
  let groups = lexical;
  let source = 'text';
  if (ai.available) {
    limit(guest.id, 'ai', 12);
    try {
      const refined = await AI.aiEcho(lexical, entries);
      if (refined.length) {
        groups = refined;
        source = 'assistant';
      }
    } catch (e) {
      console.warn('echo: assistant output discarded:', e.message);
    }
  }
  const result = { enough: true, entryCount: entries.length, groups, source, ai: ai.available };
  db.prepare('INSERT INTO echo_cache (guest_id, fingerprint, result, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(guest_id) DO UPDATE SET fingerprint = excluded.fingerprint, result = excluded.result, created_at = excluded.created_at').run(guest.id, fp, JSON.stringify(result), nowIso());
  return result;
});

route('POST', '/api/entries/:id/blueprint', async (ctx) => {
  const { guest, params } = ctx;
  const row = ownEntry(guest, params.id);
  if (row.status !== 'continuing') throw bad('Blueprints are drawn only for projects being continued.');
  const ai = AI.aiStatus();
  if (!ai.available) return { available: false, suggestions: [] };
  const entry = one(guest, row.id);
  const notes = entry.history.filter((h) => (h.kind === 'progress' || h.kind === 'reflection') && h.text).map((h) => h.text).slice(-5);
  const fp = createHash('sha1').update(`${row.updated_at}|${notes.join('|')}|${ai.provider}`).digest('hex');
  const cached = db.prepare('SELECT * FROM blueprints WHERE entry_id = ?').get(row.id);
  if (cached && cached.fingerprint === fp && !ctx.body.fresh) return { available: true, ...JSON.parse(cached.result), cached: true };
  limit(guest.id, 'ai', 12);
  let suggestions;
  try {
    suggestions = await AI.aiBlueprint(entry, notes);
  } catch (e) {
    console.warn('blueprint: assistant output discarded:', e.message);
    return { available: true, failed: true, suggestions: [] };
  }
  const result = { suggestions, at: nowIso() };
  db.prepare('INSERT INTO blueprints (entry_id, fingerprint, result, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(entry_id) DO UPDATE SET fingerprint = excluded.fingerprint, result = excluded.result, created_at = excluded.created_at').run(row.id, fp, JSON.stringify(result), nowIso());
  return { available: true, ...result };
});

/** Room 103: the recorded reasons, with groups only where the guest's own words overlap. */
route('GET', '/api/reasons', (ctx) => {
  const entries = loadEntries(ctx.guest, "AND status != 'released'").filter((e) => e.why);
  const drawers = entries.map((e) => ({ entryId: e.id, no: e.no, title: e.title, why: e.why, status: e.status }));
  const enough = entries.length >= 3;
  const groups = enough
    ? L.lexicalGroups(entries.map((e) => ({ id: e.id, title: '', description: '', why: e.why, next_action: '', url: '' })))
        .map((g) => ({ entryIds: g.entryIds, theme: g.shared.join(', '), evidence: g.evidence }))
        .filter((g) => g.theme)
    : [];
  return { drawers, groups, enough, count: entries.length };
});

route('GET', '/api/ledger', (ctx) => {
  const rows = db
    .prepare(
      `SELECT ev.id, ev.kind, ev.text, ev.at, e.id AS entry_id, e.title, e.status, e.no
       FROM events ev JOIN entries e ON e.id = ev.entry_id
       WHERE ev.guest_id = ? AND ev.kind IN ('archived','released','recovered') ORDER BY ev.id DESC`,
    )
    .all(ctx.guest.id);
  return {
    records: rows.map((r) => ({ id: r.id, entryId: r.entry_id, no: r.no, title: r.title, decision: r.kind, at: r.at, note: r.text ?? undefined, recoverable: r.status === 'archived' || r.status === 'released' })),
  };
});

/* --------------------------------------------------------------- privacy */

route('GET', '/api/privacy', (ctx) => {
  const g = ctx.guest.id;
  const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE guest_id = ?`).get(g).n;
  const ai = AI.aiStatus();
  return {
    counts: { entries: n('entries'), events: n('events'), letters: n('letters'), steps: db.prepare('SELECT COUNT(*) AS n FROM steps WHERE entry_id IN (SELECT id FROM entries WHERE guest_id = ?)').get(g).n },
    ai: { available: ai.available, provider: ai.provider },
    sentToAi: db.prepare('SELECT COUNT(*) AS n FROM letters WHERE guest_id = ? AND sent_to_ai = 1').get(g).n,
  };
});

route('GET', '/api/export', (ctx) => ({
  exportedAt: nowIso(),
  entries: loadEntries(ctx.guest),
  letters: db.prepare('SELECT * FROM letters WHERE guest_id = ?').all(ctx.guest.id).map(letterOut),
}));

route('POST', '/api/erase-all', (ctx) => {
  if (ctx.body.confirm !== 'erase everything') throw bad('Erasing everything needs your explicit confirmation.');
  db.prepare('DELETE FROM guests WHERE id = ?').run(ctx.guest.id); // everything cascades
  ctx.res.setHeader('set-cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  return { erased: true };
});

/** One-time import of entries kept by the earlier, browser-only version. */
route('POST', '/api/import', (ctx) => {
  const { guest, body } = ctx;
  const list = Array.isArray(body.entries) ? body.entries.slice(0, 500) : [];
  if ((db.prepare('SELECT COUNT(*) AS n FROM entries WHERE guest_id = ?').get(guest.id).n || 0) > 0) return { imported: 0 };
  let count = 0;
  tx(() => {
    for (const e of list) {
      const title = String(e?.title ?? '').trim().slice(0, L.LIMITS.title);
      if (!title) continue;
      const status = ['waiting', 'continuing', 'archived', 'released'].includes(e.status) ? e.status : 'waiting';
      const created = Number.isNaN(Date.parse(e.createdAt)) ? nowIso() : new Date(e.createdAt).toISOString();
      const returnOn = L.isIsoDay(e.returnOn) ? e.returnOn : L.addDays(guest.today, L.POSTPONE_DAYS);
      const id = randomUUID();
      db.prepare(
        `INSERT INTO entries (id, guest_id, no, title, description, url, why, next_action, created_at, updated_at, return_on, status, status_at, postponements)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, guest.id, ++count, title, String(e.description ?? '').slice(0, L.LIMITS.description), L.validUrl(e.url ?? '') ?? '', String(e.why ?? '').slice(0, L.LIMITS.why), String(e.next ?? '').slice(0, L.LIMITS.next), created, created, returnOn, status, created, Math.min(Number(e.postponements) || 0, L.MAX_POSTPONEMENTS));
      const kinds = ['checked-in', 'edited', 'reflection', 'progress', 'next-action', 'continued', 'returned-later', 'archived', 'released', 'recovered'];
      for (const h of Array.isArray(e.history) ? e.history.slice(0, 200) : []) if (kinds.includes(h?.kind)) db.prepare('INSERT INTO events (guest_id, entry_id, kind, text, at) VALUES (?, ?, ?, ?, ?)').run(guest.id, id, h.kind, h.text ? String(h.text).slice(0, L.LIMITS.note) : null, Number.isNaN(Date.parse(h.at)) ? created : new Date(h.at).toISOString());
    }
  });
  return { imported: count };
});

/* ---------------------------------------------------------- the server */

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

async function serveStatic(req, res) {
  if (!existsSync(DIST)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('Not built. Run `npm run build`, or use `npm run dev`.');
  }
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  let file = join(DIST, path || 'index.html');
  if (!file.startsWith(DIST)) {
    res.writeHead(403);
    return res.end();
  }
  const s = await stat(file).catch(() => null);
  if (!s || s.isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': file.includes('assets') ? 'public, max-age=31536000, immutable' : 'no-cache' });
  res.end(await readFile(file));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res).catch(() => { res.writeHead(500); res.end(); });
  try {
    if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'forgotten-guest') throw new HttpError(403, 'That request did not come from the hotel.');
    const hit = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!hit) throw new HttpError(404, 'No such room.');
    const guest = guestFor(req, res);
    const body = req.method === 'GET' ? {} : await readBody(req);
    const params = hit.re.exec(url.pathname).groups || {};
    const out = await hit.handler({ req, res, guest, body, params, query: url.searchParams });
    send(res, 200, out);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...e.extra });
    console.error(e);
    send(res, 500, { error: 'Something went wrong in the hotel’s records. Nothing you wrote has been lost on your side.' });
  }
});

server.listen(PORT, () => {
  const ai = AI.aiStatus();
  console.log(`The hotel's records are open on http://localhost:${PORT}  (assistant: ${ai.available ? ai.provider : 'none; letters are written from the record'})`);
});
