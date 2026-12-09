import { formatCode, normalizeCode } from '../../shared/crypto.js';
import { api, ApiError } from '../lib/api.js';
import { guessDeviceName, h, icon, mount } from '../lib/dom.js';
import { createFamily, joinFamily, openInvite, type OpenedInvite } from '../lib/identity.js';

const logo = () => h('div', { class: 'logo', 'aria-hidden': 'true' }, h('span'), h('span'), h('span'));

function errorBox(): HTMLParagraphElement {
  return h('p', { class: 'error', role: 'alert' });
}

function busy(btn: HTMLButtonElement, on: boolean, label?: string): void {
  btn.disabled = on;
  if (on) { btn.dataset.label = btn.textContent ?? ''; btn.textContent = label ?? 'Please wait…'; }
  else if (btn.dataset.label) btn.textContent = btn.dataset.label;
}

// ---------- welcome ----------
export function showWelcome(): void {
  mount(h('main', { class: 'screen narrow welcome' },
    logo(),
    h('h1', {}, 'Peekaboo'),
    h('p', { class: 'lede' }, 'See your baby from anywhere, and give them a calm screen made for their age.'),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary big', type: 'button', onclick: showCreate },
        icon('phone'), h('span', {}, h('strong', {}, 'I’m a parent'), h('small', {}, 'Set up this phone or computer to watch'))),
      h('button', { class: 'btn secondary big', type: 'button', onclick: () => showPair() },
        icon('tablet'), h('span', {}, h('strong', {}, 'This is for my baby'), h('small', {}, 'Turn this tablet or phone into a baby screen'))),
    ),
    h('p', { class: 'trust' }, icon('lock', 'icon small'),
      'Private by design. Video goes straight between your own devices, encrypted end to end. We never see it.'),
  ));
}

// ---------- create a family (first parent device) ----------
function showCreate(): void {
  const name = h('input', { id: 'deviceName', value: guessDeviceName('parent'), maxlength: 40, autocomplete: 'off', required: true });
  const err = errorBox();
  const btn = h('button', { class: 'btn primary wide', type: 'submit' }, 'Continue');
  const form = h('form', { class: 'stack' },
    h('label', { for: 'deviceName' }, 'Name this device'),
    name,
    h('p', { class: 'hint' }, 'So you can tell your devices apart later. Only your family sees it.'),
    btn, err,
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    busy(btn, true, 'Setting up…');
    err.textContent = '';
    try {
      await createFamily(name.value.trim());
      location.hash = '#add-baby';
      location.reload();
    } catch (ex) {
      err.textContent = (ex as Error).message;
      busy(btn, false);
    }
  });
  mount(h('main', { class: 'screen narrow' },
    backLink(showWelcome),
    h('h1', {}, 'Set up your phone'),
    h('p', { class: 'lede' }, 'This device will be able to watch your baby and control the baby screen.'),
    form,
  ));
  name.select();
}

function backLink(go: () => void): HTMLButtonElement {
  return h('button', { class: 'btn link back', type: 'button', onclick: go }, icon('back', 'icon small'), 'Back');
}

// ---------- join with a code (baby screen or another parent) ----------
export function showPair(initialCode?: string, alreadySetUp = false): void {
  if (alreadySetUp) {
    mount(h('main', { class: 'screen narrow' },
      h('h1', {}, 'This device is already set up'),
      h('p', { class: 'lede' }, 'To join a different family, first remove this device in Settings, then scan the code again.'),
      h('a', { class: 'btn primary wide', href: '/' }, 'Open Peekaboo'),
    ));
    return;
  }
  const input = h('input', {
    id: 'code', inputmode: 'text', autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: false,
    placeholder: 'XXXX-XXXX-XXXX', maxlength: 16, class: 'code-input', required: true,
  });
  const err = errorBox();
  const btn = h('button', { class: 'btn primary wide', type: 'submit' }, 'Continue');
  const form = h('form', { class: 'stack' },
    h('label', { for: 'code' }, 'Code from the parent’s phone'),
    input,
    btn, err,
  );
  input.addEventListener('input', () => {
    const raw = input.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12);
    input.value = raw.match(/.{1,4}/g)?.join('-') ?? '';
  });
  const go = async (raw: string) => {
    const code = normalizeCode(raw);
    if (!code) { err.textContent = 'That code doesn’t look right. It has 12 letters and numbers.'; return; }
    busy(btn, true, 'Checking…');
    err.textContent = '';
    try {
      showConfirmJoin(await openInvite(code));
    } catch (ex) {
      err.textContent = ex instanceof ApiError || ex instanceof Error ? ex.message : 'Something went wrong.';
      busy(btn, false);
    }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); void go(input.value); });

  mount(h('main', { class: 'screen narrow' },
    h('a', { class: 'btn link back', href: '/' }, icon('back', 'icon small'), 'Back'),
    h('h1', {}, 'Connect to your family'),
    h('ol', { class: 'steps' },
      h('li', {}, 'On the parent’s phone, open Peekaboo and tap ', h('strong', {}, 'Add a baby screen'), '.'),
      h('li', {}, 'Point this device’s camera at the code it shows, and tap the link. Or type the code below.'),
    ),
    form,
  ));
  if (initialCode) { input.value = formatCode(initialCode); void go(initialCode); }
}

function showConfirmJoin(inv: OpenedInvite): void {
  const role = inv.info.role;
  const name = h('input', { id: 'deviceName', value: guessDeviceName(role), maxlength: 40, autocomplete: 'off', required: true });
  const err = errorBox();
  const btn = h('button', { class: 'btn primary wide', type: 'submit' }, 'Join');
  const form = h('form', { class: 'stack' },
    h('label', { for: 'deviceName' }, 'Name this device'), name,
    h('p', { class: 'hint' }, role === 'baby' ? 'For example “Nursery tablet”.' : 'For example “Dad’s phone”.'),
    btn, err,
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    busy(btn, true, 'Joining…');
    try {
      await joinFamily(inv, name.value.trim());
      showWaitingApproval();
    } catch (ex) {
      err.textContent = (ex as Error).message;
      busy(btn, false);
    }
  });
  mount(h('main', { class: 'screen narrow' },
    h('div', { class: 'badge-ok' }, icon('check', 'icon'), 'Code verified'),
    h('h1', {}, role === 'baby' ? 'Make this the baby screen' : 'Add this device as a parent'),
    h('p', { class: 'lede' }, role === 'baby'
      ? 'Your family’s parent devices will be able to see and hear this device’s camera and change what it shows.'
      : 'You’ll be able to watch the baby screens in this family.'),
    form,
  ));
}

/** After joining: wait until a parent taps Allow on their phone. */
export function showWaitingApproval(): void {
  mount(h('main', { class: 'screen narrow center' },
    h('div', { class: 'spinner', 'aria-hidden': 'true' }),
    h('h1', {}, 'Almost done'),
    h('p', { class: 'lede' }, 'On the parent’s phone, tap ', h('strong', {}, 'Allow'), '. This screen will continue by itself.'),
  ));
  const check = async () => {
    try {
      const me = await api.me();
      if (me.device.approved) { location.href = '/'; return; }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { location.href = '/'; return; }
    }
    setTimeout(check, 2500);
  };
  setTimeout(check, 2500);
}

export function showRemoved(): void {
  mount(h('main', { class: 'screen narrow center' },
    h('h1', {}, 'This device was removed'),
    h('p', { class: 'lede' }, 'A parent removed it from the family, so it can no longer watch or be watched.'),
    h('a', { class: 'btn primary wide', href: '/' }, 'Start again'),
  ));
}

export function showOffline(retry: () => void): void {
  mount(h('main', { class: 'screen narrow center' },
    h('h1', {}, 'Can’t reach Peekaboo'),
    h('p', { class: 'lede' }, 'Check that this device is connected to the internet.'),
    h('button', { class: 'btn primary wide', type: 'button', onclick: retry }, 'Try again'),
  ));
}

export function showKeyLost(onReset: () => void): void {
  mount(h('main', { class: 'screen narrow center' },
    h('h1', {}, 'This device needs to be set up again'),
    h('p', { class: 'lede' }, 'Its security key was cleared by the browser. Remove it and connect it again with a new code. Nothing else is lost.'),
    h('button', { class: 'btn primary wide', type: 'button', onclick: onReset }, 'Set up again'),
    h('p', { class: 'hint' }, 'Tip: add Peekaboo to your home screen so the browser keeps its key.'),
  ));
}
