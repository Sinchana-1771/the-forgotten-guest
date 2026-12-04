import * as Store from '../data/store';

type Child = Node | string | null | false | undefined;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') element.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value as EventListener);
    else if (key in element) (element as unknown as Record<string, unknown>)[key] = value;
    else element.setAttribute(key, String(value));
  }
  for (const child of children) if (child !== null && child !== false && child !== undefined) element.append(child);
  return element;
};

export function createAccount(root: HTMLElement): { open(): void; close(): void } {
  let mode: 'login' | 'register' = 'login';
  let message = '';
  let busy = false;

  const close = () => {
    root.hidden = true;
    root.replaceChildren();
  };

  const render = () => {
    const state = Store.info();
    const account = state.account;
    if (account) {
      const password = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Password required to delete' });
      root.replaceChildren(h('div', { class: 'ac-card' },
        h('p', { class: 'ac-kicker' }, 'GUEST REGISTRY'),
        h('h2', {}, 'Your account'),
        h('p', {}, account.email),
        h('label', { class: 'ac-choice' },
          h('input', {
            type: 'checkbox',
            checked: account.aiConsent,
            onchange: async (event: Event) => {
              busy = true; render();
              const result = await Store.setAiConsent((event.currentTarget as HTMLInputElement).checked);
              busy = false; message = result.ok ? 'The preference has been recorded.' : result.error ?? '';
              render();
            },
            disabled: busy,
          }),
          h('span', {}, 'Allow the hotel’s configured assistant to process the saved words used in Rooms 202, 203 and 303.'),
        ),
        h('p', { class: 'ru-muted' }, 'When disabled, letters use the record alone, Echo uses text matching, and Blueprint suggestions remain unavailable.'),
        message ? h('p', { class: 'ru-voice', role: 'status' }, message) : null,
        h('div', { class: 'ru-actions' },
          h('button', { type: 'button', class: 'ru-btn', disabled: busy, onclick: async () => { busy = true; render(); await Store.logout(); busy = false; close(); } }, 'Log out'),
          h('button', { type: 'button', class: 'ru-btn ghost', onclick: close }, 'Close'),
        ),
        h('details', { class: 'ac-danger' },
          h('summary', {}, 'Deleting your account permanently removes your account and associated hotel records from the active database. Copies may remain temporarily in hosting-provider backups until their retention period expires.'),
          h('p', {}, 'This permanently erases the account and every intention, note, letter and decision it owns from the live hotel database. Backups held by the host may retain a copy until their normal retention period expires.'),
          h('label', { class: 'ru-field' }, h('span', { class: 'ru-label' }, 'Confirm with your password'), password),
          h('button', {
            type: 'button', class: 'ru-btn danger', disabled: busy,
            onclick: async () => {
              if (!password.value) { message = 'Enter the account password first.'; return render(); }
              busy = true; render();
              const result = await Store.deleteAccount(password.value);
              busy = false;
              if (result.ok) return close();
              message = result.error ?? 'The account could not be deleted.';
              render();
            },
          }, 'Delete my account'),
        ),
      ));
      return;
    }

    const email = h('input', { type: 'email', autocomplete: 'email', required: true, placeholder: 'you@example.com' });
    const password = h('input', { type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', required: true, minLength: 8, placeholder: 'At least 8 characters' });
    const submit = async (event: Event) => {
      event.preventDefault();
      const action = mode;
      const submittedEmail = email.value;
      const submittedPassword = password.value;
      busy = true; message = ''; render();
      if (action === 'login') {
        const result = await Store.login(submittedEmail, submittedPassword);
        busy = false;
        if (result.ok) return render();
        message = result.error ?? 'The account could not be opened.';
      } else {
        const result = await Store.register(submittedEmail, submittedPassword);
        busy = false;
        if (result.ok) {
          if (result.data?.registrationPending) {
            message = 'If this address can be registered, check its email. If you already have an account, choose Log in.';
          } else return render();
        } else message = result.error ?? 'The account could not be opened.';
      }
      render();
    };
    root.replaceChildren(h('div', { class: 'ac-card' },
      h('p', { class: 'ac-kicker' }, 'GUEST REGISTRY'),
      h('h2', {}, mode === 'login' ? 'Return to your room' : 'Register with the hotel'),
      h('p', { class: 'ru-muted' }, 'The hotel may be explored without an account. An account is required only to keep personal intentions.'),
      h('div', { class: 'ac-tabs' },
        h('button', { type: 'button', class: mode === 'login' ? 'active' : '', onclick: () => { mode = 'login'; message = ''; render(); } }, 'Log in'),
        h('button', { type: 'button', class: mode === 'register' ? 'active' : '', onclick: () => { mode = 'register'; message = ''; render(); } }, 'Register'),
      ),
      h('form', { class: 'ru-form', onsubmit: submit },
        h('label', { class: 'ru-field' }, h('span', { class: 'ru-label' }, 'Email'), email),
        h('label', { class: 'ru-field' }, h('span', { class: 'ru-label' }, 'Password'), password),
        message ? h('p', { class: 'ru-error', role: 'alert' }, message) : null,
        h('div', { class: 'ru-actions' },
          h('button', { type: 'submit', class: 'ru-btn primary', disabled: busy }, busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'),
          h('button', { type: 'button', class: 'ru-btn ghost', onclick: close }, 'Not now'),
        ),
      ),
    ));
  };

  const unsubscribe = Store.subscribe(() => { if (!root.hidden) render(); });
  window.addEventListener('beforeunload', unsubscribe, { once: true });
  return {
    open() { mode = 'login'; message = ''; busy = false; root.hidden = false; render(); },
    close,
  };
}
