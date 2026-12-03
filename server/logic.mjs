/**
 * Pure rules: dates, validation, scheduling, and the text analysis that needs
 * no AI. Kept free of I/O so it can be reasoned about and tested directly.
 */

export const MAX_POSTPONEMENTS = 3;
export const POSTPONE_DAYS = 7;
export const MAX_YEARS_AHEAD = 5;

export const LIMITS = { title: 120, description: 4000, url: 2000, why: 2000, next: 1000, note: 2000, step: 300, parting: 500 };

/* ------------------------------------------------------------------ dates */

/** Today's date (YYYY-MM-DD) in the guest's own time zone, computed on the server. */
export function todayIn(tz, now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const g = (t) => parts.find((p) => p.type === t).value;
    return `${g('year')}-${g('month')}-${g('day')}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export const isIsoDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export function formatDay(day) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/* ------------------------------------------------------------- validation */

const clean = (v) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim() : '');

export function normaliseUrl(raw) {
  const t = clean(raw);
  if (!t) return '';
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
}

/** Returns the URL when it is a plain http(s) link with a real-looking host; otherwise null. */
export function validUrl(raw) {
  try {
    const u = new URL(normaliseUrl(raw));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname || (!u.hostname.includes('.') && u.hostname !== 'localhost')) return null;
    return u.href;
  } catch {
    return null;
  }
}

/**
 * Validates entry fields. `partial` (edits) only checks the fields present.
 * Never touches status or scheduling: those change only through their own rules.
 */
export function validateEntry(body, today, { partial = false } = {}) {
  const errors = {};
  const out = {};
  const has = (k) => body && Object.prototype.hasOwnProperty.call(body, k);
  const text = (k, label, max, required = false) => {
    if (partial && !has(k)) return;
    const v = clean(body?.[k]);
    if (required && !v) errors[k] = `${label} is required.`;
    else if (v.length > max) errors[k] = `${label} is too long (${max} characters at most).`;
    else out[k] = v;
  };
  text('title', 'A title', LIMITS.title, true);
  text('description', 'The description', LIMITS.description);
  text('why', 'The reason', LIMITS.why);
  text('next', 'The next action', LIMITS.next);
  if (!partial || has('url')) {
    const raw = clean(body?.url);
    if (!raw) out.url = '';
    else if (raw.length > LIMITS.url) errors.url = 'That link is too long.';
    else {
      const ok = validUrl(raw);
      if (ok) out.url = ok;
      else errors.url = 'That does not look like a web address (for example example.com/page).';
    }
  }
  if (!partial || has('returnOn')) {
    const r = body?.returnOn;
    if (r === undefined || r === null || r === '') {
      if (!partial) out.returnOn = addDays(today, POSTPONE_DAYS);
    } else if (!isIsoDay(r)) errors.returnOn = 'Please choose a real date.';
    else if (r < today) errors.returnOn = 'The return date cannot be in the past.';
    else if (r > addDays(today, 365 * MAX_YEARS_AHEAD)) errors.returnOn = `Choose a date within ${MAX_YEARS_AHEAD} years.`;
    else out.returnOn = r;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: out };
}

/* ------------------------------------------------------------- scheduling */

/** An entry may resurface only when it is waiting and its return date has arrived: the hard floor. */
export const isDue = (e, today) => e.status === 'waiting' && e.return_on <= today;
export const canPostpone = (e) => e.postponements < MAX_POSTPONEMENTS;

/**
 * Order in which due entries receive their letter. Strictly by return date, then by
 * when they were entrusted: a deferred entry's return date moves later, so deferring
 * can never push an entry ahead of the others.
 */
export const letterOrder = (a, b) => a.return_on.localeCompare(b.return_on) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/* ------------------------------------------------------- text analysis */

const STOP = new Set(
  `about above after again against also always another because been before being below between both cannot could does doing done down during each either else even ever every from further have having here hers herself himself how however into itself just keep kept like made make many might more most much must myself never next none once only other ours ourselves over own really same should since some something still such than that their theirs them themselves then there these they this those through thus together under until upon very want wanted wants well were what when where whether which while whom whose will with within without would your yours yourself yourselves thing things need needs needed start started starting try tried idea ideas plan plans project projects someday maybe later todo`.split(/\s+/),
);

export function stem(w) {
  return w.replace(/(ing|ed|es|s)$/i, (m, _s, off) => (off >= 4 ? '' : m));
}

export function terms(text) {
  const out = new Set();
  for (const m of (text || '').toLowerCase().matchAll(/[a-z][a-z0-9'-]{3,}/g)) {
    const w = stem(m[0].replace(/'s$/, ''));
    if (w.length >= 4 && !STOP.has(w) && !STOP.has(m[0])) out.add(w);
  }
  return out;
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** The shortest verbatim span of `text` around `term`, for use as quoted evidence. */
export function snippetFor(text, term) {
  if (!text) return null;
  const lower = text.toLowerCase();
  let i = lower.indexOf(term);
  if (i < 0) return null;
  const start = Math.max(0, lower.lastIndexOf(' ', Math.max(0, i - 28)) + 1 || 0);
  let end = i + term.length + 28;
  if (end < text.length) end = text.indexOf(' ', end) === -1 ? text.length : text.indexOf(' ', end);
  return text.slice(i < 28 ? 0 : start, Math.min(end, text.length)).trim();
}

const fieldsOf = (e) => [e.title, e.description, e.why, e.next_action ?? e.next];

/**
 * Evidence-backed groups: entries that share at least two distinctive terms, or the same
 * website. A single shared word is never enough. Every group carries verbatim quotes.
 */
export function lexicalGroups(entries, { fields = fieldsOf } = {}) {
  const n = entries.length;
  if (n < 2) return [];
  const termSets = entries.map((e) => terms(fields(e).join(' ')));
  const df = new Map();
  for (const set of termSets) for (const t of set) df.set(t, (df.get(t) || 0) + 1);
  // A term used by most entries says nothing about any pair of them.
  const common = (t) => n >= 5 && df.get(t) / n > 0.6;

  const pairShared = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const shared = [...termSets[i]].filter((t) => termSets[j].has(t) && !common(t));
      const hi = hostOf(entries[i].url);
      const sameHost = hi && hi === hostOf(entries[j].url);
      if (shared.length >= 2 || sameHost) pairShared.push({ i, j, shared, host: sameHost ? hi : null });
    }

  // Union entries that are linked by pairs, but only along a shared term so groups stay coherent.
  const parent = entries.map((_, k) => k);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (const p of pairShared) parent[find(p.i)] = find(p.j);
  const buckets = new Map();
  for (const p of pairShared) {
    const r = find(p.i);
    if (!buckets.has(r)) buckets.set(r, { idx: new Set(), terms: new Map(), hosts: new Set() });
    const b = buckets.get(r);
    b.idx.add(p.i);
    b.idx.add(p.j);
    p.shared.forEach((t) => b.terms.set(t, (b.terms.get(t) || 0) + 1));
    if (p.host) b.hosts.add(p.host);
  }
  const groups = [];
  for (const b of buckets.values()) {
    const ranked = [...b.terms.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([t]) => t);
    const label = ranked.slice(0, 3);
    const evidence = [];
    for (const k of b.idx) {
      const e = entries[k];
      let quote = null;
      for (const t of ranked.concat([...b.hosts])) {
        for (const f of fields(e)) {
          quote = snippetFor(f, t);
          if (quote) break;
        }
        if (quote) break;
      }
      if (!quote && b.hosts.size) quote = e.url;
      if (quote) evidence.push({ entryId: e.id, quote });
    }
    if (evidence.length >= 2)
      groups.push({
        entryIds: evidence.map((x) => x.entryId),
        theme: b.hosts.size && !label.length ? [...b.hosts][0] : label.join(', '),
        basis: [...(label.length ? ['shared words'] : []), ...(b.hosts.size ? ['same website'] : [])].join(' and '),
        shared: label,
        hosts: [...b.hosts],
        evidence,
        strength: label.length >= 2 || b.hosts.size ? 'clear' : 'tentative',
      });
  }
  return groups.sort((a, b) => b.entryIds.length - a.entryIds.length || a.theme.localeCompare(b.theme));
}

/** Verbatim check: does `quote` appear in `haystack`, ignoring case and runs of whitespace. */
export const norm = (s) => String(s).toLowerCase().replace(/[“”"‘’']/g, "'").replace(/\s+/g, ' ').trim();
export const containsQuote = (haystack, quote) => quote && norm(haystack).includes(norm(quote));

/* ----------------------------------------------------- the fallback letter */

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * A letter built only from the record: the guest's own words and the hotel's own dates.
 * It is what the guest always receives when no assistant is available or its output
 * could not be verified.
 */
export function recordLetter(e, facts) {
  const p = [];
  const n = facts.daysWaiting;
  p.push({ text: `On ${facts.entrustedOn}, you entrusted “${e.title}” to our keeping${n > 0 ? `, and it has been ${plural(n, 'day')} since.` : '.'}` });
  if (e.description) p.push({ text: 'You described it as:', quote: e.description });
  if (e.why) p.push({ text: 'You kept it, you told us, because:', quote: e.why });
  if (e.next) p.push({ text: 'What you intended to do next:', quote: e.next });
  p.push({
    text: facts.daysLate > 0 ? `You had meant to return on ${facts.returnOn}. That was ${plural(facts.daysLate, 'day')} ago.` : `You had meant to return on ${facts.returnOn}. Today is that day.`,
  });
  if (e.postponements > 0) p.push({ text: `You have asked us to hold it again ${e.postponements === 1 ? 'once' : `${e.postponements} times`}.` });
  if (facts.lastNote) p.push({ text: 'The last note you left with it read:', quote: facts.lastNote });
  if (e.url) p.push({ text: `The resource you left with us: ${e.url}` });
  return p;
}
