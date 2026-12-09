import { formatCode, normalizeCode } from '../../shared/crypto.js';
import { api, ApiError } from '../lib/api.js';
import { guessDeviceName, h, icon, mount } from '../lib/dom.js';
import { createFamily, joinFamily, openInvite, type OpenedInvite } from '../lib/identity.js';
import { codeFromQr, startQrScanner, type Facing, type QrScanner } from '../lib/scan.js';
import type { Role } from '../../shared/protocol.js';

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
      h('button', { class: 'btn primary big', type: 'button', onclick: showParentChoice },
        icon('phone'), h('span', {}, h('strong', {}, 'I’m a parent'), h('small', {}, 'Set up this phone or computer to watch'))),
      h('button', { class: 'btn secondary big', type: 'button', onclick: () => showPair('baby') },
        icon('tablet'), h('span', {}, h('strong', {}, 'This is for my baby'), h('small', {}, 'Turn this tablet or phone into a baby screen'))),
    ),
    h('p', { class: 'trust' }, icon('lock', 'icon small'),
      'Private by design. Video goes straight between your own devices, encrypted end to end. We never see it.'),
  ));
}

// ---------- parent: first in the family, or joining one ----------
function showParentChoice(): void {
  mount(h('main', { class: 'screen narrow' },
    backLink(showWelcome),
    h('h1', {}, 'Is another parent already using Peekaboo?'),
    h('p', { class: 'lede' }, 'Parents in the same family share the same baby screens, and can all watch at the same time.'),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary big', type: 'button', onclick: showCreate },
        icon('plus'), h('span', {}, h('strong', {}, 'No, I’m the first'), h('small', {}, 'Start your family on this device'))),
      h('button', { class: 'btn secondary big', type: 'button', onclick: () => showPair('parent') },
        icon('phone'), h('span', {}, h('strong', {}, 'Yes, join them'), h('small', {}, 'You’ll scan a code from their phone'))),
    ),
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
    backLink(showParentChoice),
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
/** Stops the camera of the scanner on screen, if any, before another screen replaces it. */
let stopScanner: () => void = () => {};

/**
 * Connects this device to a family. `expect` is what the person said this device is
 * (from the welcome screens); it is undefined when they arrived through a scanned link.
 */
export function showPair(expect?: Role, initialCode?: string, alreadySetUp = false): void {
  stopScanner();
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
    h('label', { for: 'code' }, 'Or type the code shown under it'),
    input,
    btn,
  );
  input.addEventListener('input', () => {
    const raw = input.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12);
    input.value = raw.match(/.{1,4}/g)?.join('-') ?? '';
  });

  let checking = false;
  const go = async (raw: string) => {
    const code = normalizeCode(raw);
    if (!code) { err.textContent = 'That code doesn’t look right. It has 12 letters and numbers.'; return; }
    if (checking) return;
    checking = true;
    busy(btn, true, 'Checking…');
    err.textContent = '';
    try {
      const inv = await openInvite(code);
      stopScanner();
      showConfirmJoin(inv, expect);
    } catch (ex) {
      err.textContent = ex instanceof ApiError || ex instanceof Error ? ex.message : 'Something went wrong.';
      busy(btn, false);
      checking = false;
      void scanner.resume(code); // keep scanning, but don't retry the same code in a loop
    }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); void go(input.value); });

  const scanner = scanBox(expect === 'baby' ? 'user' : 'environment', (code) => {
    input.value = formatCode(code);
    void go(code);
  }, err);

  const host = location.host;
  const steps = expect === 'baby'
    ? h('ol', { class: 'steps' },
        h('li', {}, 'On your phone, open Peekaboo and tap ', h('strong', {}, 'Add a baby screen'), '.',
          h('small', { class: 'hint block' }, 'Phone not set up yet? Open ', h('strong', {}, host), ' on it first and tap ', h('strong', {}, 'I’m a parent'), '.')),
        h('li', {}, 'Hold your phone up to this screen, so its code shows in the picture below.'),
      )
    : expect === 'parent'
      ? h('ol', { class: 'steps' },
          h('li', {}, 'On the other parent’s phone, open Peekaboo, go to ', h('strong', {}, 'Parents'), ' and tap ', h('strong', {}, 'Add a parent'), '.'),
          h('li', {}, 'Point this phone at the code on their screen.'),
        )
      : h('p', { class: 'lede' }, 'Point this device at the code on the parent’s phone.');

  mount(h('main', { class: 'screen narrow' },
    h('button', { class: 'btn link back', type: 'button', onclick: () => { stopScanner(); expect === 'parent' ? showParentChoice() : showWelcome(); } },
      icon('back', 'icon small'), 'Back'),
    h('h1', {}, expect === 'baby' ? 'Connect this baby screen' : expect === 'parent' ? 'Join your family' : 'Connect to your family'),
    steps,
    scanner.el,
    err,
    form,
  ));
  if (initialCode) { input.value = formatCode(initialCode); void go(initialCode); }
  else void scanner.resume();
}

/** The camera viewfinder that reads the parent's QR code. */
function scanBox(facing: Facing, onCode: (code: string) => void, err: HTMLElement) {
  const video = h('video', { class: 'scan-video', playsinline: true, autoplay: true, muted: true });
  video.setAttribute('playsinline', '');
  video.muted = true;
  const note = h('p', { class: 'scan-note' }, 'Starting the camera…');
  const flipBtn = h('button', { class: 'btn ghost small scan-flip', type: 'button', hidden: true }, icon('camera', 'icon small'), 'Switch camera');
  const el = h('div', { class: 'scan' }, video, h('div', { class: 'scan-frame', 'aria-hidden': 'true' }), note, flipBtn);
  let current: QrScanner | null = null;
  let warned = '';
  const failed = new Set<string>();

  const resume = async (failedCode?: string) => {
    if (failedCode) failed.add(failedCode);
    if (current || !el.isConnected) return;
    if (!navigator.mediaDevices?.getUserMedia) { el.hidden = true; return; }
    try {
      current = await startQrScanner(video, facing, (text) => {
        const r = codeFromQr(text);
        if ('code' in r) {
          if (failed.has(r.code)) return false;
          note.textContent = 'Code found.';
          current = null;
          onCode(r.code);
          return true;
        }
        const msg = r.error === 'other-site' ? 'That code is for a different website.' : 'That isn’t a Peekaboo code.';
        if (warned !== msg) { warned = msg; err.textContent = msg; }
        return false;
      });
      if (!el.isConnected) { current.stop(); current = null; return; }
      note.textContent = 'Looking for the code…';
      flipBtn.hidden = !current.canFlip;
      stopScanner = () => { current?.stop(); current = null; };
    } catch {
      note.textContent = 'The camera isn’t available. Type the code below instead.';
      video.hidden = true;
      el.classList.add('off');
    }
  };
  flipBtn.onclick = () => { void current?.flip().catch(() => {}); };
  return { el, resume };
}

function showConfirmJoin(inv: OpenedInvite, expect?: Role): void {
  const role = inv.info.role;
  if (expect && role !== expect) {
    mount(h('main', { class: 'screen narrow' },
      h('h1', {}, role === 'parent' ? 'That code is for adding a parent' : 'That code is for a baby screen'),
      h('p', { class: 'lede' }, role === 'parent'
        ? h('span', {}, 'To set up the baby screen, go back on your phone and tap ', h('strong', {}, 'Add a baby screen'), ' instead.')
        : h('span', {}, 'To add a parent, the other parent opens ', h('strong', {}, 'Parents'), ' on their phone and taps ', h('strong', {}, 'Add a parent'), '.')),
      h('button', { class: 'btn primary wide', type: 'button', onclick: () => showPair(expect) }, 'Scan again'),
    ));
    return;
  }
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
      : 'You’ll be able to watch and control the baby screens in this family, at the same time as the other parents.'),
    form,
  ));
}

/** After joining: wait until a parent taps Allow on their phone. */
export function showWaitingApproval(): void {
  mount(h('main', { class: 'screen narrow center' },
    h('div', { class: 'spinner', 'aria-hidden': 'true' }),
    h('h1', {}, 'Almost done'),
    h('p', { class: 'lede' }, 'Now tap ', h('strong', {}, 'Allow'), ' on the phone that showed the code. This screen will continue by itself.'),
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
