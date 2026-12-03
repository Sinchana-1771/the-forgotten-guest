import * as S from '../data/store';

/**
 * Privacy, in ordinary language: what the hotel keeps, where, what (if anything) is sent to an
 * assistant, how to take a copy, and how to erase. It states what is true of this installation
 * (read from the server), and is honest that backups may outlive an erasure for a while.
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
  for (const kid of kids) if (kid !== null && kid !== false && kid !== undefined) el.append(kid);
  return el;
}

export function createPrivacy(root: HTMLElement): { open(): void; close(): void } {
  let status = '';
  const close = () => {
    root.hidden = true;
    root.replaceChildren();
  };

  const render = async () => {
    const r = await S.privacy();
    const p = r.ok && r.data ? r.data : null;
    const typed = h('input', { name: 'confirm', autocomplete: 'off', placeholder: 'type: erase everything', 'aria-label': 'Type erase everything to confirm' });
    const ai = p?.ai.available
      ? `An assistant (${p.ai.provider}) is configured. It is used only when you open a letter (the one entry the letter is about), the Echo Chamber (the saved words of your entries that have not been released), and when you ask for possibilities in the Blueprint Room (the one entry you chose). Your other entries are never added to a letter. Nothing else is sent: not your cookie, not your location.${p.sentToAi ? ` ${p.sentToAi} letter${p.sentToAi === 1 ? ' has' : 's have'} been composed this way.` : ''}`
      : 'No assistant is configured here. Nothing you write is sent to any outside service, and letters are written from your record alone.';
    root.replaceChildren(
      h(
        'div',
        { class: 'pv-card' },
        h('h2', {}, 'Privacy'),
        h('h3', {}, 'What the hotel keeps'),
        h('p', {}, 'Everything you entrust: titles, descriptions, links, reasons, next actions, your notes and steps, the dates, and a history of what you decided. Also the letters it wrote you.'),
        p ? h('p', { class: 'ru-muted' }, `Right now: ${p.counts.entries} entries, ${p.counts.letters} letters, ${p.counts.steps} steps, ${p.counts.events} dated events.`) : h('p', { class: 'ru-muted' }, 'The records cannot be reached just now.'),
        h('h3', {}, 'Where'),
        h('p', {}, 'In the hotel’s own database on its server, tied to an anonymous guest card kept in this browser. There is no account, no email and no name. If you clear your browser’s cookies without taking a copy, the hotel can no longer tell which records are yours.'),
        h('h3', {}, 'What is sent to an assistant'),
        h('p', {}, ai),
        h('h3', {}, 'Take a copy'),
        h('div', { class: 'ru-actions' }, h('button', { type: 'button', class: 'ru-btn', onclick: async () => { const e = await S.exportAll(); if (!e.ok) { status = e.error ?? ''; return void render(); } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(e.data, null, 2)], { type: 'application/json' })); a.download = 'forgotten-guest-records.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } }, 'Download my records')),
        h('h3', {}, 'Erase'),
        h('p', {}, 'You can erase one archived or released entry for good in the Lost and Found (Room 402). Or erase everything here. Erasing removes the text, notes, steps, letters and the record of decisions from the hotel’s database straight away. Backups kept by whoever hosts the hotel may hold a copy for a short while until they expire, and the hotel cannot reach into them.'),
        h('label', { class: 'ru-field' }, h('span', { class: 'ru-label' }, 'Type “erase everything” to confirm'), typed),
        h('div', { class: 'ru-actions' }, h('button', { type: 'button', class: 'ru-btn danger', onclick: async () => { if (typed.value.trim().toLowerCase() !== 'erase everything') { status = 'Type erase everything to confirm.'; return void render(); } const r2 = await S.eraseEverything(); status = r2.ok ? 'Everything has been erased.' : (r2.error ?? ''); await S.refresh(); void render(); } }, 'Erase everything')),
        status ? h('p', { class: 'ru-voice', role: 'status' }, status) : null,
        h('div', { class: 'ru-actions' }, h('button', { type: 'button', class: 'ru-btn ghost', onclick: close }, 'Close')),
      ),
    );
  };

  return {
    open() {
      status = '';
      root.hidden = false;
      void render();
    },
    close,
  };
}
