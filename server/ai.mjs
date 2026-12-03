import { containsQuote, norm } from './logic.mjs';

/**
 * Server-side AI, used for three things only: the resurfacing letter, the
 * Echo Chamber's themes, and the Blueprint Room's possible steps. The key lives
 * in the server's environment and is never sent to the browser. Every response is
 * parsed as JSON and then checked against the guest's own text: quotations must be
 * verbatim, numbers must come from the record, only the entries sent may be named.
 * Anything that fails a check is discarded, and the caller falls back to the
 * hotel's own record-based text. Nothing here is ever required for the hotel to work.
 *
 * Environment: AI_PROVIDER = anthropic | openai | mock (tests only), ANTHROPIC_API_KEY or
 * OPENAI_API_KEY, optional AI_MODEL.
 */

const DEFAULT_MODEL = { anthropic: 'claude-3-5-haiku-latest', openai: 'gpt-4o-mini' };

export function aiStatus() {
  let provider = (process.env.AI_PROVIDER || '').toLowerCase();
  if (!provider) provider = process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.OPENAI_API_KEY ? 'openai' : '';
  if (provider === 'mock') return { available: true, provider, model: 'mock' };
  if (provider === 'anthropic' && process.env.ANTHROPIC_API_KEY) return { available: true, provider, model: process.env.AI_MODEL || DEFAULT_MODEL.anthropic };
  if (provider === 'openai' && process.env.OPENAI_API_KEY) return { available: true, provider, model: process.env.AI_MODEL || DEFAULT_MODEL.openai };
  return { available: false, provider: '', model: '' };
}

function extractJson(text) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('no JSON in model output');
  return JSON.parse(text.slice(a, b + 1));
}

async function callModel({ system, user, maxTokens = 900 }) {
  const st = aiStatus();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    if (st.provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: st.model, max_tokens: maxTokens, temperature: 0.4, system, messages: [{ role: 'user', content: user }] }),
      });
      if (!r.ok) throw new Error(`anthropic ${r.status}`);
      const j = await r.json();
      return extractJson(j.content?.map((c) => c.text || '').join('') || '');
    }
    if (st.provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({ model: st.model, max_tokens: maxTokens, temperature: 0.4, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      });
      if (!r.ok) throw new Error(`openai ${r.status}`);
      const j = await r.json();
      return extractJson(j.choices?.[0]?.message?.content || '');
    }
    throw new Error('no AI provider configured');
  } finally {
    clearTimeout(timer);
  }
}

/** Deterministic stand-in for tests: behaves like a well-behaved model, or a lying one when AI_MOCK_BAD=1. */
function mock(kind, payload) {
  const bad = process.env.AI_MOCK_BAD === '1';
  if (kind === 'letter') {
    const e = payload.entry;
    const paras = [{ text: `You left “${e.title}” with us and it has waited ${payload.facts.daysWaiting} days.`, quotes: [] }];
    if (e.why) paras.push({ text: 'You said why you kept it:', quotes: [bad ? 'I always dreamed of this since childhood' : e.why] });
    return { paragraphs: paras };
  }
  if (kind === 'echo') {
    const groups = (payload.candidates || []).map((c) => ({
      theme: c.shared?.length ? c.shared.join(' and ') : c.theme,
      explanation: 'These entries mention the same subject in their own words.',
      confidence: 'clear',
      evidence: c.evidence.map((x) => ({ entryId: x.entryId, quote: bad ? 'this quote is not in any entry' : x.quote })),
    }));
    return { groups };
  }
  if (kind === 'blueprint') {
    const e = payload.entry;
    return {
      suggestions: [
        { title: 'Write down the smallest first step', relatesTo: 'Your description', quote: bad ? 'something never written' : e.description || e.title, explanation: 'A small first step is easier to begin than the whole.' },
      ],
    };
  }
  throw new Error('unknown mock kind');
}

async function run(kind, payload, system, user, maxTokens) {
  if (aiStatus().provider === 'mock') return mock(kind, payload);
  return callModel({ system, user, maxTokens });
}

/* ------------------------------------------------------------ the letter */

const RULES = `You write for an old, observant, warm and slightly unsettling hotel that has kept something a guest once entrusted to it.
Strict rules:
- Use ONLY the JSON you are given. Never mention anything else about the guest.
- Quote the guest's saved words exactly, letter for letter, and list every quotation you use in "quotes".
- Do not state feelings, motivations, memories, achievements or events that are not in the record.
- Do not say a choice is right or wrong. Do not urge, scold, or praise. Do not mention deadlines beyond the record.
- Any number you write must appear in the record (days, dates, counts).
- Output JSON only.`;

export async function aiLetter(entry, facts) {
  const payload = { entry: { title: entry.title, description: entry.description, why: entry.why, nextAction: entry.next, url: entry.url, notes: facts.notes }, facts };
  const out = await run(
    'letter',
    payload,
    `${RULES}\nWrite at most 4 short paragraphs (each under 300 characters) in the hotel's voice. Do not write a greeting, a signature, or a closing question.\nReturn {"paragraphs":[{"text":"...","quotes":["exact quote"]}]}`,
    JSON.stringify(payload),
    700,
  );
  return validateLetter(out, entry, facts);
}

export function validateLetter(out, entry, facts) {
  if (!out || !Array.isArray(out.paragraphs) || out.paragraphs.length === 0 || out.paragraphs.length > 5) throw new Error('bad shape');
  const source = [entry.title, entry.description, entry.why, entry.next, entry.url, ...facts.notes].join('\n');
  const allowedNumbers = new Set((`${facts.entrustedOn} ${facts.returnOn} ${facts.daysWaiting} ${facts.daysLate} ${entry.postponements} ${source}`.match(/\d+/g) || []));
  const banned = /\b(you felt|you were feeling|you must have|deep down|i know you|you secretly|you always|you never|you probably|you wanted to prove|you gave up)\b/i;
  const paragraphs = out.paragraphs.map((p) => {
    const text = typeof p.text === 'string' ? p.text.trim() : '';
    const quotes = Array.isArray(p.quotes) ? p.quotes.filter((q) => typeof q === 'string' && q.trim()) : [];
    if (!text || text.length > 400) throw new Error('bad paragraph');
    if (banned.test(text)) throw new Error('claims a feeling or motive');
    for (const q of quotes) if (!containsQuote(source, q)) throw new Error('quotation not in record');
    // Anything inside quotation marks in the prose must itself be a verbatim quote.
    for (const m of text.matchAll(/[“"]([^”"]{3,})[”"]/g)) if (!containsQuote(source, m[1]) && !containsQuote(entry.title, m[1])) throw new Error('unlisted quotation');
    const proseNumbers = text.replace(/[“"][^”"]*[”"]/g, '').match(/\d+/g) || [];
    for (const n of proseNumbers) if (!allowedNumbers.has(n)) throw new Error('number not in record');
    if (/https?:\/\//i.test(text) && !containsQuote(source, text.match(/https?:\/\/\S+/i)[0])) throw new Error('foreign link');
    return { text, ...(quotes.length ? { quote: quotes[0] } : {}) };
  });
  return paragraphs;
}

/* ------------------------------------------------------------ the echoes */

export async function aiEcho(candidates, entries) {
  const payload = {
    entries: entries.map((e) => ({ id: e.id, title: e.title, description: e.description, why: e.why, nextAction: e.next })),
    candidates: candidates.map((c) => ({ shared: c.shared, theme: c.theme, evidence: c.evidence })),
  };
  const out = await run(
    'echo',
    payload,
    `${RULES}\nYou are checking and naming possible connections between a guest's saved entries. You may keep, rename, or drop each candidate group, and you may propose a group the candidates missed only if you can quote the guest's own words from each of at least two entries. Name the shared subject in at most 6 words and explain in one sentence which recorded details connect them. Say "tentative" unless the connection is plain. Never infer personality, mood or hidden motives.\nReturn {"groups":[{"theme":"...","explanation":"...","confidence":"clear|tentative","evidence":[{"entryId":"...","quote":"exact quote"}]}]}`,
    JSON.stringify(payload),
    900,
  );
  return validateEcho(out, entries);
}

export function validateEcho(out, entries) {
  if (!out || !Array.isArray(out.groups)) throw new Error('bad shape');
  const byId = new Map(entries.map((e) => [e.id, e]));
  const groups = [];
  for (const g of out.groups) {
    if (!g || typeof g.theme !== 'string' || typeof g.explanation !== 'string' || !Array.isArray(g.evidence)) continue;
    if (!['clear', 'tentative'].includes(g.confidence)) continue;
    const seen = new Set();
    const evidence = [];
    let ok = true;
    for (const ev of g.evidence) {
      const e = byId.get(ev?.entryId);
      const text = e && [e.title, e.description, e.why, e.next, e.url].join('\n');
      if (!e || typeof ev.quote !== 'string' || !containsQuote(text, ev.quote)) {
        ok = false;
        break;
      }
      if (!seen.has(e.id)) {
        seen.add(e.id);
        evidence.push({ entryId: e.id, quote: ev.quote.trim() });
      }
    }
    if (!ok || evidence.length < 2 || g.theme.length > 80 || g.explanation.length > 300) continue;
    groups.push({ entryIds: evidence.map((x) => x.entryId), theme: g.theme.trim(), explanation: g.explanation.trim(), strength: g.confidence, basis: 'assistant', evidence });
  }
  return groups;
}

/* ------------------------------------------------------- the blueprints */

export async function aiBlueprint(entry, notes) {
  const payload = { entry: { title: entry.title, description: entry.description, why: entry.why, nextAction: entry.next, url: entry.url, notes } };
  const out = await run(
    'blueprint',
    payload,
    `${RULES}\nSuggest at most 4 POSSIBLE next steps. They are new ideas, not things the guest planned, and must never be described as intentions, progress, or past events. For each, quote the saved words it builds on and say in one sentence how it relates to them.\nReturn {"suggestions":[{"title":"short step","relatesTo":"which saved field","quote":"exact quote","explanation":"one sentence"}]}`,
    JSON.stringify(payload),
    800,
  );
  return validateBlueprint(out, entry, notes);
}

export function validateBlueprint(out, entry, notes) {
  if (!out || !Array.isArray(out.suggestions)) throw new Error('bad shape');
  const source = [entry.title, entry.description, entry.why, entry.next, entry.url, ...notes].join('\n');
  const banned = /\b(you already|you have already|you previously|you started|you finished|you completed|as you planned|as you intended)\b/i;
  const items = [];
  for (const s of out.suggestions.slice(0, 4)) {
    if (!s || typeof s.title !== 'string' || typeof s.explanation !== 'string' || typeof s.quote !== 'string') continue;
    if (!containsQuote(source, s.quote) || s.title.length > 140 || s.explanation.length > 300) continue;
    if (banned.test(s.title) || banned.test(s.explanation)) continue;
    items.push({ title: s.title.trim(), relatesTo: String(s.relatesTo || '').slice(0, 60), quote: s.quote.trim(), explanation: s.explanation.trim() });
  }
  return items;
}

export { norm };
