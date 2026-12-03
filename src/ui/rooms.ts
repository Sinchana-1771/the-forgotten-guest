import * as S from '../data/store';
import { roomByNumber } from '../data/floors';
import type { Entry, LedgerRecord, Letter } from '../data/store';

/**
 * The twelve rooms' interfaces. One panel, one source of truth (the hotel's server, via
 * data/store.ts): every room is a different question put to the same records, so a change
 * made in one room is seen in all the others. Written in an old hotel's voice, never as a
 * dashboard: no scores, no streaks, no nagging, and no decision presented as the right one.
 */

type Child = Node | string | null | false | undefined;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el) (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  put(el, ...kids);
  return el;
}

function put(parent: HTMLElement, ...kids: Child[]): void {
  for (const k of kids) if (k !== null && k !== false && k !== undefined) parent.append(k);
}

const btn = (label: string, onClick: () => void, cls = '', attrs: Record<string, unknown> = {}) => h('button', { type: 'button', class: `ru-btn ${cls}`.trim(), onclick: onClick, ...attrs }, label);
const field = (label: string, input: HTMLElement, hint = '', error = '') =>
  h('label', { class: `ru-field${error ? ' invalid' : ''}` }, h('span', { class: 'ru-label' }, label), input, error ? h('span', { class: 'ru-error', role: 'alert' }, error) : null, hint && !error ? h('span', { class: 'ru-hint' }, hint) : null);
const input = (name: string, value = '', attrs: Record<string, unknown> = {}) => h('input', { name, value, autocomplete: 'off', ...attrs });
const area = (name: string, value = '', rows = 3, attrs: Record<string, unknown> = {}) => h('textarea', { name, value, rows, ...attrs });
const voice = (t: string) => h('p', { class: 'ru-voice' }, t);
const quiet = (t: string) => h('p', { class: 'ru-empty' }, t);
const muted = (t: string) => h('p', { class: 'ru-muted' }, t);
const day = (iso: string) => S.formatStamp(iso);

function openLink(e: Entry): HTMLElement | null {
  const href = S.safeHref(e.url);
  if (!href) return e.url ? h('span', { class: 'ru-muted' }, e.url) : null;
  return h('a', { class: 'ru-btn ru-link', href, target: '_blank', rel: 'noopener noreferrer' }, 'Open the resource ↗');
}

const STATUS_LABEL: Record<S.Status, string> = { waiting: 'Waiting', continuing: 'Continuing', archived: 'Archived', released: 'Released' };

function entryCard(e: Entry, selected: boolean, onPick: () => void, sub = ''): HTMLElement {
  return h(
    'button',
    { type: 'button', class: `ru-card${selected ? ' selected' : ''}`, onclick: onPick },
    h('span', { class: 'ru-card-no' }, `No. ${String(e.no).padStart(4, '0')}`),
    h('span', { class: 'ru-card-title' }, e.title),
    sub ? h('span', { class: 'ru-card-sub' }, sub) : null,
  );
}

function detailRows(e: Entry): HTMLElement {
  const row = (k: string, v: string) => (v ? h('div', { class: 'ru-row' }, h('dt', {}, k), h('dd', {}, v)) : null);
  return h(
    'dl',
    { class: 'ru-dl' },
    row('Status', STATUS_LABEL[e.status]),
    row('Entrusted', day(e.createdAt)),
    row('Description', e.description),
    row('Why you kept it', e.why),
    row('What you meant to do next', e.next),
    e.status === 'waiting' ? row('Meant to return', S.formatDay(e.returnOn)) : null,
    row('Resource', e.url),
  );
}

const HISTORY_LABEL: Record<S.HistoryKind, string> = {
  'checked-in': 'Entrusted',
  edited: 'Amended',
  rescheduled: 'Return date changed',
  reflection: 'Reflection',
  progress: 'Progress',
  'next-action': 'New next action',
  continued: 'Continued',
  'returned-later': 'Held for later',
  archived: 'Archived',
  released: 'Released',
  recovered: 'Recovered',
};

function historyList(e: Entry, kinds?: S.HistoryKind[]): HTMLElement | null {
  const items = e.history.filter((x) => (kinds ? kinds.includes(x.kind) : true));
  if (!items.length) return null;
  return h(
    'ul',
    { class: 'ru-history' },
    ...items
      .slice()
      .reverse()
      .map((x) => h('li', {}, h('span', { class: 'ru-muted' }, `${day(x.at)} · ${HISTORY_LABEL[x.kind]}`), x.text ? h('span', {}, ` ${x.kind === 'rescheduled' || x.kind === 'returned-later' ? S.formatDay(x.text) : x.text}`) : null)),
  );
}

/** Inline two-step confirmation: nothing leaves the guest's keeping on a single click. */
function confirmBlock(message: string, confirmLabel: string, onConfirm: (note: string) => void, onCancel: () => void, withNote = false): HTMLElement {
  const note = withNote ? area('parting', '', 2, { maxLength: 500 }) : null;
  return h('div', { class: 'ru-confirm', role: 'alertdialog' }, h('p', {}, message), note ? field('A parting word (optional)', note) : null, h('div', { class: 'ru-actions' }, btn(confirmLabel, () => onConfirm(note?.value ?? ''), 'danger'), btn('Not yet', onCancel)));
}

const split = (listEl: HTMLElement, detailEl: HTMLElement | null, emptyText: string) =>
  h('div', { class: 'ru-split' }, h('div', { class: 'ru-list' }, listEl), h('div', { class: 'ru-detail' }, detailEl ?? quiet(emptyText)));

export interface RoomUi {
  open(roomNumber: number): void;
  close(): void;
}

interface Draft {
  title: string;
  description: string;
  url: string;
  why: string;
  next: string;
  returnOn: string;
  token: string;
}
const newDraft = (): Draft => ({ title: '', description: '', url: '', why: '', next: '', returnOn: S.addDaysTo(S.info().today, S.info().rules.postponeDays), token: crypto.randomUUID() });

export function createRoomUi(root: HTMLElement, onLeave: () => void): RoomUi {
  let room = 0;
  let unsub: (() => void) | null = null;
  // View state, reset whenever a room is opened.
  let sel: string | null = null;
  let peek: string | null = null; // an entry opened from another room's view
  let editing = false;
  let confirming: string | null = null;
  let message = '';
  let busy = false;
  let receipt: Entry | null = null;
  let draft: Draft = newDraft();
  let fieldErrors: Record<string, string> = {};
  let formError = '';
  let q = '';
  let statusFilter = 'active';
  let sort = 'created';
  let openDrawer: string | null = null;
  let dismissed = new Set<string>();
  // Resources fetched from the server for the current room.
  let res: Record<string, unknown> = {};
  const pending = new Set<string>();
  const failed: Record<string, string> = {};

  const load = <T,>(key: string, fetcher: () => Promise<S.Result<T>>): T | undefined => {
    if (key in res) return res[key] as T;
    if (!pending.has(key)) {
      pending.add(key);
      fetcher().then((r) => {
        pending.delete(key);
        if (r.ok) res[key] = r.data;
        else {
          failed[key] = r.error ?? '';
          res[key] = null;
        }
        if (room) render();
      });
    }
    return undefined;
  };

  const render = () => {
    const meta = roomByNumber(room);
    if (!meta) return;
    const body = h('div', { class: 'ru-body' });
    const info = S.info();
    if (!info.online) put(body, h('div', { class: 'ru-offline', role: 'alert' }, h('p', {}, 'The hotel’s records cannot be reached just now. What you write here is not being kept until they return.'), btn('Try again', () => void S.refresh())));
    if (info.authRequired) {
      put(body, voice('You may visit every room without registering. Sign in only when you wish the hotel to keep something personal.'), btn('Sign in or register', () => document.getElementById('btn-account')?.click(), 'primary'));
    }
    if (!info.authRequired && peek) {
      const e = S.get(peek);
      if (e) put(body, peekView(e));
      else peek = null;
    }
    if (!info.authRequired && !peek) VIEWS[room]?.(body);
    root.replaceChildren(
      h('header', { class: 'ru-head' }, h('p', { class: 'ru-floor' }, `Floor ${meta.floor.no} · ${meta.floor.name}`), h('h2', {}, h('span', { class: 'ru-num' }, String(room)), ` ${meta.room.name}`), h('p', { class: 'ru-purpose' }, meta.room.purpose)),
      body,
      h('footer', { class: 'ru-foot' }, btn('Leave the room', onLeave, 'ghost')),
    );
  };

  const reset = () => {
    sel = null;
    peek = null;
    editing = false;
    confirming = null;
    message = '';
    busy = false;
    receipt = null;
    fieldErrors = {};
    formError = '';
    q = '';
    statusFilter = 'active';
    sort = 'created';
    openDrawer = null;
    dismissed = new Set();
    res = {};
    pending.clear();
  };

  const choose = (id: string) => {
    sel = id;
    editing = false;
    confirming = null;
    message = '';
    render();
  };
  const pick = (list: Entry[]): Entry | undefined => list.find((e) => e.id === sel);

  /** Runs a mutation, shows its error, and renders. */
  const act = async (p: Promise<S.Result>, ok?: () => void) => {
    busy = true;
    render();
    const r = await p;
    busy = false;
    if (r.ok) {
      message = '';
      ok?.();
    } else message = r.error ?? 'That could not be done.';
    render();
    return r;
  };

  const peekView = (e: Entry): HTMLElement =>
    h('div', {}, btn('← Back', () => { peek = null; render(); }, 'ghost'), h('h3', {}, e.title), detailRows(e), h('div', { class: 'ru-actions' }, openLink(e)), h('h4', {}, 'Its history'), historyList(e));

  /* ======================================================= Floor 1 */

  const view101 = (body: HTMLElement) => {
    if (receipt) {
      const r = receipt;
      put(
        body,
        h('div', { class: 'ru-receipt' }, h('p', { class: 'ru-stamp' }, 'RECEIVED'), h('p', { class: 'ru-receipt-title' }, r.title), h('p', {}, `Entry No. ${String(r.no).padStart(4, '0')} · received ${day(r.createdAt)}`), h('p', {}, `The hotel will write to you on ${S.formatDay(r.returnOn)}, and not before.`)),
        voice('Your intentions have been kept in good order.'),
        h('div', { class: 'ru-actions' }, btn('Entrust another', () => { receipt = null; render(); })),
      );
      return;
    }
    const info = S.info();
    const maxDate = S.addDaysTo(info.today, 365 * 5);
    const f = {
      title: input('title', draft.title, { maxLength: 120, required: true, placeholder: 'What is it called?' }),
      description: area('description', draft.description, 3, { maxLength: 4000 }),
      url: input('url', draft.url, { placeholder: 'A link, if there is one', inputMode: 'url' }),
      why: area('why', draft.why, 2, { maxLength: 2000 }),
      next: area('next', draft.next, 2, { maxLength: 1000 }),
      returnOn: input('returnOn', draft.returnOn, { type: 'date', min: info.today, max: maxDate }),
    };
    // Keep everything typed, whatever happens: the draft is the form's memory.
    (Object.keys(f) as Array<keyof typeof f>).forEach((k) => f[k].addEventListener('input', () => { (draft as unknown as Record<string, string>)[k] = (f[k] as HTMLInputElement).value; }));
    const submit = h('button', { type: 'submit', class: 'ru-btn primary', disabled: busy }, busy ? 'Handing it over…' : 'Entrust it to the hotel');
    put(
      body,
      voice('Tell us what you wish to entrust. We will keep it as you describe it. Only a title is needed.'),
      h(
        'form',
        {
          class: 'ru-form',
          noValidate: true,
          onsubmit: async (ev: Event) => {
            ev.preventDefault();
            if (busy) return;
            fieldErrors = {};
            formError = '';
            if (!draft.title.trim()) fieldErrors.title = 'The register needs a title.';
            if (draft.url.trim() && !/^[\w+.-]+:\/\/|^[^\s/]+\.[^\s/]+/.test(draft.url.trim())) fieldErrors.url = 'That does not look like a web address (for example example.com/page).';
            if (!draft.returnOn) draft.returnOn = S.addDaysTo(info.today, info.rules.postponeDays);
            if (draft.returnOn < info.today) fieldErrors.returnOn = 'The return date cannot be in the past.';
            if (draft.returnOn > maxDate) fieldErrors.returnOn = 'Please choose a date within five years.';
            if (Object.keys(fieldErrors).length) return render();
            busy = true;
            render();
            const r = await S.addEntry({ ...draft, clientToken: draft.token });
            busy = false;
            if (r.ok && r.data) {
              receipt = r.data.entry;
              draft = newDraft();
            } else {
              fieldErrors = r.errors ?? {};
              formError = r.error ?? 'It could not be received. What you wrote is still here.';
            }
            render();
          },
        },
        field('Title', f.title, '', fieldErrors.title),
        field('Description (optional)', f.description, '', fieldErrors.description),
        field('A link (optional)', f.url, '', fieldErrors.url),
        field('Why did you want to keep it? (optional)', f.why, '', fieldErrors.why),
        field('What did you mean to do with it next? (optional)', f.next, '', fieldErrors.next),
        field('When do you mean to return to it?', f.returnOn, 'On that day a letter will be waiting in Room 202. Not before.', fieldErrors.returnOn),
        formError ? h('p', { class: 'ru-error', role: 'alert' }, formError) : null,
        h('div', { class: 'ru-actions' }, submit),
      ),
    );
  };

  const view102 = (body: HTMLElement) => {
    const toolbar = h('div', { class: 'ru-toolbar' });
    const search = input('q', q, { type: 'search', placeholder: 'Search titles and descriptions', 'aria-label': 'Search the register' });
    const statusSel = h('select', { 'aria-label': 'Filter by status' }, ...[['active', 'Active'], ['waiting', 'Waiting'], ['continuing', 'Continuing'], ['archived', 'Archived'], ['released', 'Released'], ['all', 'All']].map(([v, l]) => h('option', { value: v, selected: v === statusFilter }, l)));
    const sortSel = h('select', { 'aria-label': 'Sort' }, ...[['created', 'Newest entrusted'], ['return', 'Return date'], ['revised', 'Recently revised']].map(([v, l]) => h('option', { value: v, selected: v === sort }, l)));
    put(toolbar, search, statusSel, sortSel);
    const listHost = h('div', { class: 'ru-list-host' });
    const matches = (): Entry[] => {
      const needle = q.trim().toLowerCase();
      let list = S.all().filter((e) => (statusFilter === 'all' ? true : statusFilter === 'active' ? e.status === 'waiting' || e.status === 'continuing' : e.status === statusFilter));
      if (needle) list = list.filter((e) => (e.title + ' ' + e.description).toLowerCase().includes(needle));
      list.sort((a, b) => (sort === 'return' ? a.returnOn.localeCompare(b.returnOn) : sort === 'revised' ? b.updatedAt.localeCompare(a.updatedAt) : b.createdAt.localeCompare(a.createdAt)));
      return list;
    };
    const fill = () => {
      const list = matches();
      listHost.replaceChildren(...(list.length ? list.map((x) => entryCard(x, x.id === sel, () => choose(x.id), `${STATUS_LABEL[x.status]}${x.status === 'waiting' ? ' · ' + S.returnPhrase(x) : ''}`)) : [quiet(S.all().length ? 'Nothing in the register matches that.' : 'Nothing has been entrusted yet. Room 101 is open to you.')]));
    };
    search.addEventListener('input', () => { q = (search as HTMLInputElement).value; fill(); });
    statusSel.addEventListener('change', () => { statusFilter = (statusSel as HTMLSelectElement).value; fill(); });
    sortSel.addEventListener('change', () => { sort = (sortSel as HTMLSelectElement).value; fill(); });
    fill();

    const e = S.get(sel ?? '');
    let detail: HTMLElement | null = null;
    if (e) {
      if (editing) {
        const f = {
          title: input('title', e.title, { maxLength: 120 }),
          description: area('description', e.description, 3),
          url: input('url', e.url),
          why: area('why', e.why, 2),
          next: area('next', e.next, 2),
          returnOn: input('returnOn', e.returnOn, { type: 'date', min: S.info().today }),
        };
        detail = h(
          'div',
          {},
          h('h3', {}, 'Amend the entry'),
          h(
            'form',
            {
              class: 'ru-form',
              noValidate: true,
              onsubmit: async (ev: Event) => {
                ev.preventDefault();
                if (busy) return;
                const patch: Parameters<typeof S.editEntry>[1] = { title: f.title.value, description: f.description.value, url: f.url.value, why: f.why.value, next: f.next.value };
                if (e.status === 'waiting' && f.returnOn.value && f.returnOn.value !== e.returnOn) patch.returnOn = f.returnOn.value;
                busy = true;
                const r = await S.editEntry(e.id, patch);
                busy = false;
                if (r.ok) {
                  editing = false;
                  fieldErrors = {};
                  message = 'Amended in the register. Its status and return date are as they were.';
                } else {
                  fieldErrors = r.errors ?? {};
                  message = r.error ?? '';
                }
                render();
              },
            },
            field('Title', f.title, '', fieldErrors.title),
            field('Description', f.description, '', fieldErrors.description),
            field('Link', f.url, '', fieldErrors.url),
            field('Why you kept it', f.why, '', fieldErrors.why),
            field('What you meant to do next', f.next, '', fieldErrors.next),
            e.status === 'waiting' ? field('Meant to return', f.returnOn, 'Changes only if you pick a different date.', fieldErrors.returnOn) : null,
            message ? h('p', { class: 'ru-error', role: 'alert' }, message) : null,
            h('div', { class: 'ru-actions' }, h('button', { type: 'submit', class: 'ru-btn primary', disabled: busy }, 'Save changes'), btn('Cancel', () => { editing = false; fieldErrors = {}; message = ''; render(); }, 'ghost')),
          ),
        );
      } else {
        detail = h('div', {}, h('h3', {}, e.title), detailRows(e), message ? voice(message) : null, h('div', { class: 'ru-actions' }, btn('Amend…', () => { editing = true; message = ''; render(); }), openLink(e)), h('h4', {}, 'Its history'), historyList(e));
      }
    }
    put(body, toolbar, h('div', { class: 'ru-split' }, h('div', { class: 'ru-list' }, listHost), h('div', { class: 'ru-detail' }, detail ?? quiet('Choose an entry to read it, or to amend it.'))));
  };

  const view103 = (body: HTMLElement) => {
    const data = load('reasons', S.reasons) as S.ReasonsResult | undefined;
    if (data === undefined) return put(body, quiet('The drawers are being opened…'));
    if (!data) return put(body, quiet(failed.reasons || 'The cabinet cannot be opened just now.'));
    if (!data.drawers.length) return put(body, voice('The drawers are empty. Each reason you record in Room 101 is filed here.'));
    const chosen = data.drawers.find((d) => d.entryId === openDrawer);
    const grid = h('div', { class: 'ru-drawers' }, ...data.drawers.map((d) => h('button', { type: 'button', class: `ru-drawer${d.entryId === openDrawer ? ' open' : ''}`, onclick: () => { openDrawer = d.entryId; render(); }, 'aria-label': `Drawer ${d.no}: ${d.title}` }, h('span', { class: 'ru-drawer-no' }, String(d.no).padStart(2, '0')), h('span', { class: 'ru-drawer-label' }, d.title))));
    const entry = chosen ? S.get(chosen.entryId) : undefined;
    put(
      body,
      grid,
      chosen
        ? h('div', { class: 'ru-slip' }, h('p', { class: 'ru-q' }, 'Why you kept it'), h('p', { class: 'ru-a' }, `“${chosen.why}”`), h('p', { class: 'ru-muted' }, chosen.title), entry ? btn('Open the entry', () => { peek = entry.id; render(); }) : null)
        : quiet('Open a drawer to read the reason recorded inside.'),
      data.enough
        ? data.groups.length
          ? h('section', {}, h('h4', {}, 'Reasons that share words'), ...data.groups.map((g) => h('article', { class: 'ru-note' }, h('p', {}, h('strong', {}, g.theme)), ...g.evidence.map((ev) => h('p', { class: 'ru-muted' }, `${S.get(ev.entryId)?.title ?? ''}: “${ev.quote}”`)), h('div', { class: 'ru-actions' }, ...g.entryIds.map((id) => btn(`Open No. ${String(S.get(id)?.no ?? 0).padStart(4, '0')}`, () => { peek = id; render(); }, 'ghost'))))))
          : quiet('No two reasons share enough of the same words to group. They are kept apart.')
        : quiet('The cabinets are waiting for more recorded reasons before anything can be grouped.'),
    );
  };

  /* ======================================================= Floor 2 */

  const view201 = (body: HTMLElement) => {
    const waiting = S.waitingEntries();
    const due = S.dueEntries();
    if (!waiting.length && !due.length) return put(body, voice('No one is waiting. Everything entrusted has been answered, or nothing has yet been entrusted.'));
    put(
      body,
      due.length ? h('section', {}, h('h4', {}, 'Eligible now'), voice(due.length === 1 ? 'One return date has arrived. Its letter is in Room 202.' : `${due.length} return dates have arrived. Room 202 presents their letters one at a time.`), h('div', { class: 'ru-tags' }, ...due.map((e) => tag(e, true)))) : null,
      h('section', {}, h('h4', {}, 'Still waiting'), waiting.length ? h('div', { class: 'ru-tags' }, ...waiting.map((e) => tag(e, false))) : quiet('Nothing is waiting for a future date.'), waiting.length ? muted('An entry is never opened before its date.') : null),
    );
  };
  const tag = (e: Entry, ready: boolean) =>
    h('button', { type: 'button', class: `ru-tag${ready ? ' ready' : ''}`, onclick: () => { peek = e.id; render(); } }, h('span', { class: 'ru-tag-no' }, `No. ${String(e.no).padStart(4, '0')}`), h('span', { class: 'ru-tag-title' }, e.title), h('span', { class: 'ru-tag-line' }, `${S.waitingPhrase(e)} · ${ready ? 'return date arrived' : S.returnPhrase(e)}`), h('span', { class: 'ru-tag-line' }, `Return date: ${S.formatDay(e.returnOn)}`));

  const view202 = (body: HTMLElement) => {
    const data = load('letter', S.activeLetter) as { letter: Letter | null; entry?: Entry; waiting: number } | undefined;
    const history = load('letters', S.letterHistory) as { letters: Letter[] } | undefined;
    if (message) put(body, voice(message));
    if (data === undefined) return put(body, quiet('Looking through the post…'));
    if (!data) return put(body, quiet(failed.letter || 'The post cannot be reached just now. Your entries are safe.'));
    const letter = data.letter;
    const e = data.entry ? (S.get(data.entry.id) ?? data.entry) : undefined;
    if (!letter || !e) {
      put(body, voice('No letters tonight. We will write when a return date arrives, and not before.'));
    } else {
      const decide = (decision: S.Decision, msg: string, note = '') =>
        act(S.decide(e.id, decision, note), () => {
          message = msg;
          confirming = null;
          delete res.letter;
          delete res.letters;
        });
      const stuck = !e.canPostpone;
      put(
        body,
        h(
          'div',
          { class: 'ru-letter' },
          h('p', { class: 'ru-letter-head' }, 'To the guest of the hotel,'),
          ...letter.paragraphs.map((p) => h('p', {}, p.text, p.quote ? h('span', { class: 'ru-quote' }, ` “${p.quote}”`) : null)),
          h('p', { class: 'ru-letter-sign' }, 'The Forgotten Guest'),
          h('p', { class: 'ru-letter-meta' }, letter.source === 'assistant' ? 'Composed with the hotel’s assistant. Every quotation was checked against your record.' : 'Written from your record alone.'),
          confirming === 'release'
            ? confirmBlock(`Release “${e.title}”? The record is kept in the Final Ledger and can be recovered later.`, 'Release it', (note) => void decide('release', 'It has been released. The record remains in the Final Ledger.', note), () => { confirming = null; render(); }, true)
            : h(
                'div',
                { class: 'ru-actions' },
                btn('Continue', () => void decide('continue', 'It waits for you at the Workshop (Room 301).'), 'primary', { disabled: busy }),
                stuck ? h('span', { class: 'ru-muted ru-inline' }, `Held ${S.info().rules.maxPostponements} times already. The hotel will not hold it a fourth.`) : btn(`Return Later (${S.info().rules.postponeDays} days)`, () => void decide('return_later', `Held. We will write again on ${S.formatDay(S.addDaysTo(S.info().today, S.info().rules.postponeDays))}, and not before.`), '', { disabled: busy }),
                btn('Archive', () => void decide('archive', 'Archived. It rests in the Lost and Found (Room 402).'), '', { disabled: busy }),
                btn('Release…', () => { confirming = 'release'; render(); }, 'ghost'),
              ),
        ),
        data.waiting ? muted(`${data.waiting === 1 ? 'Another letter is' : `${data.waiting} more letters are`} waiting. They are given one at a time.`) : null,
      );
    }
    const kept = history?.letters ?? [];
    if (kept.length)
      put(
        body,
        h('section', {}, h('h4', {}, 'Letters kept'), ...kept.map((l) => h('details', { class: 'ru-kept' }, h('summary', {}, `${day(l.createdAt)} · ${l.entryTitle} · ${l.decision?.replace('_', ' ')}`), ...l.paragraphs.map((p) => h('p', {}, p.text, p.quote ? ` “${p.quote}”` : '')), btn('Remove this letter', () => void act(S.removeLetter(l.id), () => { delete res.letters; }), 'ghost')))),
      );
  };

  const view203 = (body: HTMLElement) => {
    const data = load('echo', S.echo) as S.EchoResult | undefined;
    if (data === undefined) return put(body, quiet('Listening…'));
    if (!data) return put(body, quiet(failed.echo || 'The chamber cannot be reached just now.'));
    if (!data.enough) return put(body, voice('The chamber is quiet. It needs at least two entrusted intentions before it can hear anything between them.'));
    if (!data.groups.length) return put(body, voice('Nothing echoes. Your entries share no subject strongly enough to say so, and the hotel will not invent one.'), muted(`${data.entryCount} entries listened to; released ones are never heard.`));
    put(
      body,
      voice('Where your own words meet. These are possibilities drawn from what you wrote, not facts about you.'),
      h('div', { class: 'ru-stack' }, ...data.groups.map((g) =>
        h('article', { class: 'ru-note' },
          h('h3', {}, g.theme, ' ', h('span', { class: `ru-pill ${g.strength}` }, g.strength === 'clear' ? 'plain' : 'tentative')),
          h('p', {}, g.explanation),
          ...g.evidence.map((ev) => { const en = S.get(ev.entryId); return h('p', { class: 'ru-evidence' }, h('span', { class: 'ru-muted' }, `${en?.title ?? ''}: `), `“${ev.quote}”`); }),
          h('div', { class: 'ru-actions' }, ...g.entryIds.map((id) => btn(`Open ${S.get(id)?.title ?? 'entry'}`, () => { peek = id; render(); }, 'ghost'))),
          h('p', { class: 'ru-muted' }, g.basis === 'assistant' ? 'Suggested by the hotel’s assistant from your words. Quotations verified.' : `Found by comparing your words (${g.basis}).`),
        ))),
    );
  };

  /* ======================================================= Floor 3 */

  const continuing = () => S.byStatus('continuing');

  const view301 = (body: HTMLElement) => {
    const list = continuing();
    const e = pick(list);
    const listEl = h('div', {}, ...list.map((x) => entryCard(x, x.id === sel, () => choose(x.id), x.next ? `next: ${x.next}` : 'no next action yet')));
    const detail = e ? h('div', {}, h('h3', {}, e.title), detailRows(e), h('p', {}, h('span', { class: 'ru-muted' }, 'Next action on record: '), e.next || 'none yet'), h('div', { class: 'ru-actions' }, openLink(e), btn('Open the original entry', () => { peek = e.id; render(); }, 'ghost')), h('h4', {}, 'Its history'), historyList(e)) : null;
    put(body, list.length ? split(listEl, detail, 'Choose a project from the bench.') : voice('The bench is bare. Choose “Continue” on a letter in Room 202 and it will be waiting here.'));
  };

  const view302 = (body: HTMLElement) => {
    const list = continuing();
    if (!sel && list.length === 1) sel = list[0].id;
    const e = pick(list);
    if (!list.length) return put(body, voice('Nothing is on the table. Continue an entry from Room 202 to bring it here.'));
    const listEl = h('div', {}, ...list.map((x) => entryCard(x, x.id === sel, () => choose(x.id))));
    let detail: HTMLElement | null = null;
    if (e) {
      const stopped = S.lastOf(e, 'progress');
      const note = area('progress', '', 3, { maxLength: 2000 });
      const next = input('next', '', { placeholder: e.next || 'Record a new next action', maxLength: 1000 });
      detail = h(
        'div',
        {},
        h('h3', {}, e.title),
        e.description ? h('p', {}, e.description) : null,
        h('p', {}, h('span', { class: 'ru-muted' }, 'Next action now: '), e.next || 'none yet'),
        stopped ? h('p', { class: 'ru-voice' }, `Where you stopped (${day(stopped.at)}): “${stopped.text}”`) : null,
        message ? h('p', { class: 'ru-error', role: 'alert' }, message) : null,
        field('Where are you with it?', note),
        h('div', { class: 'ru-actions' }, btn('Leave this note', () => { if (note.value.trim()) void act(S.addNote(e.id, 'progress', note.value)); }, '', { disabled: busy })),
        field('A new next action', next),
        h('div', { class: 'ru-actions' }, btn('Record it', () => { if (next.value.trim()) void act(S.setNextAction(e.id, next.value)); }, '', { disabled: busy }), openLink(e)),
        h('h4', {}, 'Notes so far'),
        historyList(e, ['progress', 'next-action']),
      );
    }
    put(body, voice('The worktable has not been cleared.'), list.length > 1 ? split(listEl, detail, 'Choose what to work on.') : detail);
  };

  const view303 = (body: HTMLElement) => {
    const list = continuing();
    if (!sel && list.length === 1) sel = list[0].id;
    const e = pick(list);
    if (!list.length) return put(body, voice('No blueprints are drawn. Continue an entry from Room 202 first.'));
    const listEl = h('div', {}, ...list.map((x) => entryCard(x, x.id === sel, () => { dismissed = new Set(); delete res[`bp:${x.id}`]; choose(x.id); })));
    let detail: HTMLElement | null = null;
    if (e) {
      const step = input('step', '', { placeholder: 'A step you are considering', maxLength: 300 });
      const key = `bp:${e.id}`;
      const bp = res[key] as { available: boolean; failed?: boolean; suggestions: S.Suggestion[] } | undefined;
      const possibilities = !S.info().ai.available
        ? muted('No assistant is configured, so the hotel offers no suggestions. Your own steps below are all yours.')
        : bp === undefined
          ? h('div', { class: 'ru-actions' }, btn(pending.has(key) ? 'Drawing…' : 'Ask for possibilities', () => { if (pending.has(key)) return; pending.add(key); render(); S.blueprint(e.id).then((r) => { pending.delete(key); res[key] = r.ok ? r.data : { available: true, failed: true, suggestions: [] }; render(); }); }), muted('Sends this entry’s saved words to the hotel’s assistant. Nothing else.'))
          : bp.failed
            ? muted('The assistant could not give a grounded answer this time. Nothing is lost; your own steps remain.')
            : !bp.suggestions.length
              ? muted('No grounded suggestion could be drawn from what was saved.')
              : h('div', { class: 'ru-stack' }, ...bp.suggestions.filter((s) => !dismissed.has(s.title)).map((s) => h('article', { class: 'ru-note possible' }, h('p', { class: 'ru-tagline' }, 'A POSSIBILITY, NOT SOMETHING YOU PLANNED'), h('h3', {}, s.title), h('p', { class: 'ru-evidence' }, h('span', { class: 'ru-muted' }, `Builds on ${s.relatesTo || 'your saved words'}: `), `“${s.quote}”`), h('p', {}, s.explanation), h('div', { class: 'ru-actions' }, btn('Keep as one of my steps', () => void act(S.addStep(e.id, s.title, 'suggestion'), () => dismissed.add(s.title))), btn('Set it aside', () => { dismissed.add(s.title); render(); }, 'ghost')))));
      detail = h(
        'div',
        {},
        h('h3', {}, e.title),
        muted('What follows is only what you recorded.'),
        ...S.outlineFor(e).map((sct) => h('section', { class: 'ru-section' }, h('h4', {}, sct.heading), ...sct.lines.map((l) => h('p', {}, l)))),
        h('h4', {}, 'Possible next steps'),
        possibilities,
        h('h4', {}, 'Your steps'),
        e.steps.length ? h('ol', { class: 'ru-steps' }, ...e.steps.map((t) => h('li', {}, t.text, t.origin === 'suggestion' ? h('span', { class: 'ru-muted' }, ' (from a suggestion you kept)') : null, ' ', h('button', { type: 'button', class: 'ru-x', 'aria-label': `Remove step: ${t.text}`, onclick: () => void act(S.removeStep(e.id, t.id)) }, '×')))) : quiet('No steps yet. You decide which to keep and in what order.'),
        h('div', { class: 'ru-actions' }, step, btn('Add step', () => { if (step.value.trim()) void act(S.addStep(e.id, step.value)); }, '', { disabled: busy })),
        message ? h('p', { class: 'ru-error', role: 'alert' }, message) : null,
      );
    }
    put(body, list.length > 1 ? split(listEl, detail, 'Unroll a blueprint: choose a project.') : detail);
  };

  /* ======================================================= Floor 4 */

  const view401 = (body: HTMLElement) => {
    const list = S.active();
    const e = pick(list);
    put(
      body,
      h('section', { class: 'ru-explain' }, h('h4', {}, 'What releasing means'), h('p', {}, 'The hotel stops keeping it. It will never write to you about it again, and it no longer appears in the Registry or the Waiting Room.'), h('p', {}, 'Nothing is erased. The record stays in the Final Ledger, and you may take it back in the Lost and Found. Only you can erase it for good.')),
      message ? voice(message) : null,
    );
    const listEl = h('div', {}, ...list.map((x) => entryCard(x, x.id === sel, () => choose(x.id))));
    let detail: HTMLElement | null = null;
    if (e) {
      detail = h(
        'div',
        {},
        h('h3', {}, e.title),
        detailRows(e),
        confirming === 'release'
          ? confirmBlock(`Release “${e.title}”? You may say a few words as you let it go.`, 'Release it', (note) => void act(S.decide(e.id, 'release', note), () => { sel = null; confirming = null; message = 'It is released. We do not question why a guest leaves. We only keep the record.'; }), () => { confirming = null; render(); }, true)
          : h('div', { class: 'ru-actions' }, btn('Release…', () => { confirming = 'release'; render(); }, 'danger'), btn('Archive instead', () => void act(S.decide(e.id, 'archive'), () => { sel = null; message = 'Archived. It rests in the Lost and Found.'; }), 'ghost')),
      );
    }
    put(body, list.length ? split(listEl, detail, 'Choose what you are ready to set down.') : voice('There is nothing to release.'));
  };

  const view402 = (body: HTMLElement) => {
    const list = S.byStatus('archived', 'released').sort((a, b) => b.statusAt.localeCompare(a.statusAt));
    const e = pick(list);
    const listEl = h('div', {}, ...list.map((x) => entryCard(x, x.id === sel, () => choose(x.id), `${x.status} ${day(x.statusAt)}`)));
    let detail: HTMLElement | null = null;
    if (e) {
      const typed = input('confirmErase', '', { placeholder: 'type erase', 'aria-label': 'Type erase to confirm' });
      detail = h(
        'div',
        {},
        h('h3', {}, e.title),
        detailRows(e),
        historyList(e),
        confirming === 'recover'
          ? confirmBlock(`Take “${e.title}” back into the hotel’s keeping? It will wait again, with a return date a week from today.`, 'Recover it', () => void act(S.recover(e.id), () => { sel = null; confirming = null; message = 'Returned to the register (Room 102).'; }), () => { confirming = null; render(); })
          : confirming === 'erase'
            ? h('div', { class: 'ru-confirm', role: 'alertdialog' }, h('p', {}, `Erase “${e.title}” for good? Its text, notes, letters and every record of its decisions will be removed from the hotel. This cannot be undone. Backups kept by the hotel’s host may hold a copy for a short time before they expire.`), field('Type “erase” to confirm', typed), h('div', { class: 'ru-actions' }, btn('Erase it for good', () => { if (typed.value.trim().toLowerCase() === 'erase') void act(S.erase(e.id), () => { sel = null; confirming = null; message = 'It has been erased.'; }); else { message = 'Type the word erase to confirm.'; render(); } }, 'danger'), btn('Not yet', () => { confirming = null; message = ''; render(); })))
            : h('div', { class: 'ru-actions' }, btn('Recover…', () => { confirming = 'recover'; render(); }), btn('Erase for good…', () => { confirming = 'erase'; message = ''; render(); }, 'ghost'), openLink(e)),
        message ? h('p', { class: 'ru-error', role: 'alert' }, message) : null,
      );
    }
    put(body, message && !e ? voice(message) : null, list.length ? split(listEl, detail, 'Look through what was left. Nothing returns unless you say so.') : voice('Nothing has been left behind.'));
  };

  const view403 = (body: HTMLElement) => {
    const data = load('ledger', S.ledger) as { records: LedgerRecord[] } | undefined;
    if (data === undefined) return put(body, quiet('Opening the ledger…'));
    if (!data) return put(body, quiet(failed.ledger || 'The ledger cannot be opened just now.'));
    const rec = data.records;
    const a = rec.filter((r) => r.decision === 'archived').length;
    const r = rec.filter((x) => x.decision === 'released').length;
    put(
      body,
      voice('We do not question why a guest leaves. We only keep the record.'),
      h('p', { class: 'ru-muted' }, `${a} archived · ${r} released`),
      rec.length
        ? h('table', { class: 'ru-ledger' }, h('thead', {}, h('tr', {}, ...['No.', 'Entry', 'Decision', 'Date', 'Now'].map((t) => h('th', {}, t)))), h('tbody', {}, ...rec.map((x) => h('tr', {}, h('td', {}, String(x.no).padStart(4, '0')), h('td', {}, x.title, x.note ? h('span', { class: 'ru-muted' }, ` “${x.note}”`) : null), h('td', {}, x.decision === 'archived' ? 'Archived' : x.decision === 'released' ? 'Released' : 'Recovered'), h('td', {}, day(x.at)), h('td', {}, x.recoverable ? 'Recoverable' : x.decision === 'recovered' ? 'Kept' : '—')))))
        : quiet('The ledger is blank.'),
      h('p', { class: 'ru-hint' }, 'The hotel records what was archived and released. It does not record whether anything was finished.'),
    );
  };

  const VIEWS: Record<number, (body: HTMLElement) => void> = {
    101: view101, 102: view102, 103: view103,
    201: view201, 202: view202, 203: view203,
    301: view301, 302: view302, 303: view303,
    401: view401, 402: view402, 403: view403,
  };

  return {
    open(n: number) {
      room = n;
      reset();
      unsub?.();
      // Anything the server changed makes fetched resources stale; refetch and redraw a tick later so a handler can finish.
      unsub = S.subscribe(() => queueMicrotask(() => {
        if (!room) return;
        res = {};
        pending.clear();
        render();
      }));
      root.hidden = false;
      void S.refresh().then(() => room && render());
      render();
    },
    close() {
      unsub?.();
      unsub = null;
      room = 0;
      root.hidden = true;
      root.replaceChildren();
    },
  };
}
