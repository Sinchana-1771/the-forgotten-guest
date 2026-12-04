/**
 * The browser's view of the hotel's records. The records themselves live on the
 * hotel's server (server/index.mjs, SQLite); this module only caches what the
 * server last said so rooms can render synchronously, and sends every change
 * back to the server before it is believed. Nothing is kept in the browser as the
 * source of truth: if the server cannot be reached, the rooms say so plainly.
 *
 * States:
 *   waiting    entrusted, with a return date (letters appear when it arrives)
 *   continuing the guest chose Continue
 *   archived   the guest chose Archive
 *   released   the guest chose Release
 * Archive and Release are states with a dated event, never deletion. Only an explicit,
 * confirmed erasure removes a record.
 */

export type Status = 'waiting' | 'continuing' | 'archived' | 'released';
export type Decision = 'continue' | 'return_later' | 'archive' | 'release';

export type HistoryKind =
  | 'checked-in'
  | 'edited'
  | 'rescheduled'
  | 'reflection'
  | 'progress'
  | 'next-action'
  | 'continued'
  | 'returned-later'
  | 'archived'
  | 'released'
  | 'recovered';

export interface HistoryItem {
  at: string;
  kind: HistoryKind;
  text?: string;
}

export interface Step {
  id: number;
  text: string;
  origin: 'guest' | 'suggestion';
}

export interface Entry {
  id: string;
  no: number;
  title: string;
  description: string;
  url: string;
  why: string;
  next: string;
  createdAt: string;
  updatedAt: string;
  returnOn: string;
  status: Status;
  statusAt: string;
  postponements: number;
  canPostpone: boolean;
  /** Computed by the server from the stored return date and status. */
  due: boolean;
  daysWaiting: number;
  daysUntilReturn: number;
  steps: Step[];
  history: HistoryItem[];
}

export interface LetterParagraph {
  text: string;
  quote?: string;
}
export interface Letter {
  id: string;
  entryId: string;
  entryTitle: string;
  createdAt: string;
  source: 'record' | 'assistant';
  verified: boolean;
  decision: Decision | null;
  decidedAt: string | null;
  paragraphs: LetterParagraph[];
}
export interface Evidence {
  entryId: string;
  quote: string;
}
export interface Connection {
  entryIds: string[];
  theme: string;
  explanation: string;
  strength: 'clear' | 'tentative';
  basis: string;
  evidence: Evidence[];
}
export interface EchoResult {
  enough: boolean;
  entryCount: number;
  groups: Connection[];
  source: 'none' | 'text' | 'assistant';
  ai: boolean;
}
export interface ReasonsResult {
  drawers: Array<{ entryId: string; no: number; title: string; why: string; status: Status }>;
  groups: Array<{ entryIds: string[]; theme: string; evidence: Evidence[] }>;
  enough: boolean;
  count: number;
}
export interface LedgerRecord {
  id: number;
  entryId: string;
  no: number;
  title: string;
  decision: 'archived' | 'released' | 'recovered';
  at: string;
  note?: string;
  recoverable: boolean;
}
export interface Suggestion {
  title: string;
  relatesTo: string;
  quote: string;
  explanation: string;
}

export interface Result<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  errors?: Record<string, string>;
  authRequired?: boolean;
}

export interface Account {
  email: string;
  aiConsent: boolean;
}

/* ------------------------------------------------------------------ state */

type Listener = () => void;
const listeners = new Set<Listener>();
let entries: Entry[] = [];
let today = localDay();
let online = true;
let loaded = false;
let ai = { available: false, provider: '' };
let rules = { maxPostponements: 3, postponeDays: 7 };
let account: Account | null = null;
let authRequired = false;

export const subscribe = (fn: Listener): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const notify = () => listeners.forEach((fn) => fn());

export const info = () => ({ today, online, loaded, ai, rules, account, authRequired });

function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* -------------------------------------------------------------------- api */

async function api<T>(method: string, path: string, body?: unknown): Promise<Result<T>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30_000);
  try {
    const r = await fetch(path, {
      method,
      signal: ctl.signal,
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'forgotten-guest',
        'x-guest-tz': Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!online) {
      online = true;
      notify();
    }
    if (!r.ok) {
      const needsAccount = j.authRequired === true || r.status === 401;
      if (needsAccount && !authRequired) {
        authRequired = true;
        account = null;
        entries = [];
        loaded = true;
        notify();
      }
      return { ok: false, error: String(j.error ?? 'The hotel could not do that.'), errors: j.errors as Record<string, string> | undefined, authRequired: needsAccount };
    }
    return { ok: true, data: j as T };
  } catch {
    if (online) {
      online = false;
      notify();
    }
    return { ok: false, error: 'The hotel’s records cannot be reached. Nothing has been lost from what you wrote here.' };
  } finally {
    clearTimeout(timer);
  }
}

function put(e: Entry): void {
  const i = entries.findIndex((x) => x.id === e.id);
  if (i >= 0) entries[i] = e;
  else entries.push(e);
}

async function mutate(method: string, path: string, body?: unknown): Promise<Result<{ entry: Entry }>> {
  const r = await api<{ entry: Entry }>(method, path, body);
  if (r.ok && r.data?.entry) put(r.data.entry);
  if (r.ok) notify();
  return r;
}

/** Loads session and entries; also moves entries kept by the earlier browser-only version into the hotel's records. */
export async function init(): Promise<void> {
  const s = await api<{ today: string; ai: typeof ai; rules: typeof rules; account: Account | null; authRequired: boolean }>('GET', '/api/session');
  if (s.ok && s.data) {
    today = s.data.today;
    ai = s.data.ai;
    rules = s.data.rules;
    account = s.data.account;
    authRequired = s.data.authRequired;
  }
  if (authRequired) {
    entries = [];
    loaded = true;
    notify();
    return;
  }
  await refresh();
  try {
    const legacy = localStorage.getItem('forgotten-guest:v1');
    if (legacy && online && entries.length === 0) {
      const parsed = JSON.parse(legacy);
      if (Array.isArray(parsed) && parsed.length) {
        const r = await api<{ imported: number }>('POST', '/api/import', { entries: parsed });
        if (r.ok) {
          localStorage.setItem('forgotten-guest:v1:imported', legacy);
          localStorage.removeItem('forgotten-guest:v1');
          await refresh();
        }
      }
    }
  } catch {
    /* unreadable legacy data is left alone */
  }
}

export async function refresh(): Promise<boolean> {
  if (authRequired) return false;
  const r = await api<{ today: string; entries: Entry[] }>('GET', '/api/entries');
  if (r.ok && r.data) {
    entries = r.data.entries;
    today = r.data.today;
    loaded = true;
    notify();
  }
  return r.ok;
}

/* --------------------------------------------------------------- account */

export async function register(email: string, password: string): Promise<Result<{ signedIn: boolean; needsVerification: boolean; registrationPending: boolean }>> {
  const result = await api<{ account: { email: string } | null; signedIn: boolean; needsVerification: boolean; registrationPending: boolean }>('POST', '/api/auth/register', { email, password });
  if (result.ok && result.data?.signedIn) await init();
  return result;
}

export async function login(email: string, password: string): Promise<Result> {
  const result = await api('POST', '/api/auth/login', { email, password });
  if (result.ok) {
    authRequired = false;
    await init();
  }
  return result;
}

export async function logout(): Promise<Result> {
  const result = await api('POST', '/api/auth/logout');
  if (result.ok) {
    entries = [];
    account = null;
    authRequired = true;
    loaded = true;
    ai = { available: false, provider: '' };
    notify();
  }
  return result;
}

export async function setAiConsent(allowed: boolean): Promise<Result> {
  const result = await api<{ account: Account }>('PATCH', '/api/account/ai-consent', { allowed });
  if (result.ok && result.data) {
    account = result.data.account;
    await init();
  }
  return result;
}

export async function deleteAccount(password: string): Promise<Result> {
  const result = await api('DELETE', '/api/account', { password, confirm: 'delete my account' });
  if (result.ok) {
    entries = [];
    account = null;
    authRequired = true;
    loaded = true;
    ai = { available: false, provider: '' };
    notify();
  }
  return result;
}

/* ---------------------------------------------------------------- queries */

export const all = (): Entry[] => entries.slice();
export const get = (id: string): Entry | undefined => entries.find((e) => e.id === id);
export const byStatus = (...s: Status[]): Entry[] => entries.filter((e) => s.includes(e.status));
export const active = (): Entry[] => byStatus('waiting', 'continuing');
export const dueEntries = (): Entry[] => entries.filter((e) => e.due).sort((a, b) => a.returnOn.localeCompare(b.returnOn) || a.createdAt.localeCompare(b.createdAt));
export const waitingEntries = (): Entry[] => entries.filter((e) => e.status === 'waiting' && !e.due).sort((a, b) => a.returnOn.localeCompare(b.returnOn));

/* -------------------------------------------------------------- mutations */

export interface NewEntry {
  title: string;
  description: string;
  url: string;
  why: string;
  next: string;
  returnOn: string;
  clientToken: string;
}
export const addEntry = (d: NewEntry) => mutate('POST', '/api/entries', d);
export const editEntry = (id: string, patch: Partial<Pick<Entry, 'title' | 'description' | 'url' | 'why' | 'next' | 'returnOn'>>) => mutate('PATCH', `/api/entries/${id}`, patch);
export const addNote = (id: string, kind: 'reflection' | 'progress', text: string) => mutate('POST', `/api/entries/${id}/notes`, { kind, text });
export const setNextAction = (id: string, text: string) => mutate('POST', `/api/entries/${id}/next-action`, { text });
export const addStep = (id: string, text: string, origin: 'guest' | 'suggestion' = 'guest') => mutate('POST', `/api/entries/${id}/steps`, { text, origin });
export const removeStep = (id: string, stepId: number) => mutate('DELETE', `/api/entries/${id}/steps/${stepId}`);
export const decide = (id: string, decision: Decision, note = '') => mutate('POST', `/api/entries/${id}/decision`, { decision, note });
export const recover = (id: string) => mutate('POST', `/api/entries/${id}/recover`);

export async function erase(id: string): Promise<Result> {
  const r = await api('DELETE', `/api/entries/${id}`, { confirm: 'erase' });
  if (r.ok) {
    entries = entries.filter((e) => e.id !== id);
    notify();
  }
  return r;
}

/* ------------------------------------------------------- derived resources */

export const activeLetter = () => api<{ letter: Letter | null; entry?: Entry; waiting: number }>('GET', '/api/letters/active');
export const letterHistory = () => api<{ letters: Letter[] }>('GET', '/api/letters');
export const removeLetter = (id: string) => api('DELETE', `/api/letters/${id}`);
export const echo = () => api<EchoResult>('GET', '/api/echo');
export const reasons = () => api<ReasonsResult>('GET', '/api/reasons');
export const ledger = () => api<{ records: LedgerRecord[] }>('GET', '/api/ledger');
export const blueprint = (id: string, fresh = false) => api<{ available: boolean; failed?: boolean; suggestions: Suggestion[] }>('POST', `/api/entries/${id}/blueprint`, { fresh });
export const privacy = () => api<{ counts: Record<string, number>; ai: { available: boolean; configured: boolean; consent: boolean; provider: string }; sentToAi: number }>('GET', '/api/privacy');
export const exportAll = () => api<Record<string, unknown>>('GET', '/api/export');
export async function eraseEverything(): Promise<Result> {
  const r = await api('POST', '/api/erase-all', { confirm: 'erase everything' });
  if (r.ok) {
    entries = [];
    notify();
  }
  return r;
}

/* ----------------------------------------------------------------- helpers */

export function formatDay(day: string): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}
export const formatStamp = (iso: string): string => formatDay(localDay(new Date(iso)));
export const addDaysTo = (day: string, n: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + n));
};

export function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

export function lastOf(e: Entry, ...kinds: HistoryKind[]): HistoryItem | undefined {
  for (let i = e.history.length - 1; i >= 0; i--) if (kinds.includes(e.history[i].kind)) return e.history[i];
  return undefined;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const waitingPhrase = (e: Entry) => (e.daysWaiting === 0 ? 'entrusted today' : `waiting ${plural(e.daysWaiting, 'day')}`);
export function returnPhrase(e: Entry): string {
  const d = e.daysUntilReturn;
  if (d === 0) return 'due today';
  return d > 0 ? `returns in ${plural(d, 'day')}` : `${plural(-d, 'day')} past its date`;
}

export interface OutlineSection {
  heading: string;
  lines: string[];
}
/** The Blueprint Room's recorded facts, laid out in order. Nothing is added to them. */
export function outlineFor(e: Entry): OutlineSection[] {
  const s: OutlineSection[] = [];
  const began = [e.description, e.why && `Kept because: ${e.why}`].filter(Boolean);
  s.push({ heading: 'Where it began', lines: began.length ? began : ['You did not describe it. Room 102 lets you add a description.'] });
  s.push({ heading: 'What you intended next', lines: [e.next || 'No next action was recorded. Room 302 lets you record one.'] });
  const progress = e.history.filter((h) => h.kind === 'progress' || h.kind === 'next-action').map((h) => `${formatStamp(h.at)}: ${h.kind === 'next-action' ? 'new next action' : 'note'}. ${h.text ?? ''}`);
  if (progress.length) s.push({ heading: 'What you have recorded since', lines: progress });
  if (e.url) s.push({ heading: 'Resource', lines: [e.url] });
  return s;
}
