import { formatCode } from '../../shared/crypto.js';
import type { Role } from '../../shared/protocol.js';
import { api } from '../lib/api.js';
import { confirmDialog, h, icon, mount, timeAgo, toast } from '../lib/dom.js';
import { approveClaim, createInvite, denyClaim, forgetDevice, reviewClaims, type ClaimReview, type FamilyDevice } from '../lib/identity.js';
import { qrCanvas } from '../lib/qr.js';
import type { Session } from '../lib/session.js';

type Cleanup = () => void;

function topBar(title: string, back?: string, right?: Node): HTMLElement {
  return h('header', { class: 'top' },
    back ? h('a', { class: 'btn link back', href: back }, icon('back', 'icon small'), 'Back') : h('span', { class: 'brand' }, h('span', { class: 'dot-logo' }), 'Peekaboo'),
    h('h1', { class: 'sr-only' }, title),
    right ?? h('span'),
  );
}

// ---------- approvals ----------
function approvalCard(s: Session, r: ClaimReview, done: () => void): HTMLElement {
  const d = r.claim.device;
  const kind = d.role === 'baby' ? 'a baby screen' : 'a parent device';
  const allow = h('button', { class: 'btn primary', type: 'button' }, 'Allow');
  const deny = h('button', { class: 'btn ghost', type: 'button' }, 'Not mine');
  allow.onclick = async () => {
    allow.disabled = deny.disabled = true;
    try {
      await approveClaim(s.identity, s.familyId, r.claim);
      toast(`${d.name} is connected.`);
      await s.refresh();
      if (location.hash.startsWith('#add')) location.hash = '';
      done();
    }
    catch (e) { toast((e as Error).message); allow.disabled = deny.disabled = false; }
  };
  deny.onclick = async () => {
    allow.disabled = deny.disabled = true;
    try { await denyClaim(r.claim); toast('Removed.'); await s.refresh(); done(); }
    catch (e) { toast((e as Error).message); allow.disabled = deny.disabled = false; }
  };
  if (!r.verified) {
    return h('div', { class: 'banner warn' },
      h('p', {}, h('strong', {}, d.name), ` joined as ${kind}, but this device can’t confirm it used your code. Remove it if you don’t recognise it.`),
      h('div', { class: 'row' }, deny),
    );
  }
  return h('div', { class: 'banner' },
    h('p', {}, h('strong', {}, d.name), ` wants to join as ${kind}. Is this your device?`),
    h('div', { class: 'row' }, allow, deny),
  );
}

async function approvalsBox(s: Session): Promise<HTMLElement> {
  const box = h('div', { class: 'stack' });
  const render = async () => {
    const list = await reviewClaims().catch(() => []);
    box.replaceChildren(...list.map((r) => approvalCard(s, r, () => void render())));
  };
  await render();
  return box;
}

// ---------- home ----------
export function showHome(s: Session): Cleanup {
  const babies = h('div', { class: 'cards' });
  const parents = h('div', { class: 'people' });
  const approvals = h('div');
  const conn = h('p', { class: 'conn-note', hidden: true }, 'Reconnecting to Peekaboo…');

  const render = () => {
    conn.hidden = s.sig.up;
    parents.replaceChildren(
      ...s.devices.filter((d) => d.role === 'parent').map((d) => {
        const me = d.id === s.identity.id;
        const on = me || (d.trusted && s.online.has(d.id));
        return h('span', { class: `person ${on ? 'online' : ''}`, title: on ? 'Online' : `Last seen ${timeAgo(d.lastSeen)}` },
          h('span', { class: 'status-dot' }), d.name, me ? h('small', {}, ' (this device)') : null);
      }),
      h('a', { class: 'btn ghost small', href: '#add-parent' }, icon('plus', 'icon small'), 'Add a parent'),
    );
    const list = s.devices.filter((d) => d.role === 'baby');
    if (!list.length) {
      babies.replaceChildren(h('div', { class: 'empty' },
        h('div', { class: 'empty-art', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
        h('h2', {}, 'Add your first baby screen'),
        h('p', {}, 'Use any spare tablet or phone. Put it where your baby can see it, with the front camera facing them.'),
        h('a', { class: 'btn primary', href: '#add-baby' }, icon('plus', 'icon small'), 'Add a baby screen'),
      ));
      return;
    }
    babies.replaceChildren(...list.map((d) => babyCard(s, d)), h('a', { class: 'card add', href: '#add-baby' }, icon('plus'), 'Add a baby screen'));
  };

  mount(h('div', { class: 'page' },
    topBar('Home', undefined, h('a', { class: 'btn icon-btn', href: '#settings', 'aria-label': 'Settings' }, icon('gear'))),
    h('main', { class: 'screen' },
      conn,
      approvals,
      h('h2', { class: 'section-title' }, 'Baby screens'),
      babies,
      h('h2', { class: 'section-title' }, 'Parents'),
      h('p', { class: 'hint' }, 'Every parent here can watch and control the baby screens, at the same time.'),
      parents,
      h('p', { class: 'trust' }, icon('lock', 'icon small'), 'Encrypted end to end. Only devices you approved can see the camera.'),
    ),
  ));
  render();
  void approvalsBox(s).then((b) => approvals.replaceChildren(b));
  const unsub = s.subscribe(() => {
    render();
    void approvalsBox(s).then((b) => approvals.replaceChildren(b));
  });
  return unsub;
}

function babyCard(s: Session, d: FamilyDevice): HTMLElement {
  const online = s.online.has(d.id);
  const status = !d.trusted ? 'Waiting for approval' : online ? 'On' : `Off · last seen ${timeAgo(d.lastSeen)}`;
  return h('article', { class: `card baby-card ${online && d.trusted ? 'online' : ''}` },
    h('div', { class: 'baby-card-art', 'aria-hidden': 'true' }, icon('tablet')),
    h('div', { class: 'baby-card-text' },
      h('h3', {}, d.name),
      h('p', { class: 'status' }, h('span', { class: 'status-dot' }), status),
    ),
    online && d.trusted
      ? h('a', { class: 'btn primary', href: `#watch/${d.id}` }, 'Watch')
      : h('span', { class: 'hint' }, d.trusted ? 'Turn it on to watch' : ''),
  );
}

// ---------- add a device (QR + code) ----------
export function showAdd(s: Session, role: Role): Cleanup {
  let stopped = false;
  let timer = 0;
  const body = h('div', { class: 'stack' });
  const title = role === 'baby' ? 'Add a baby screen' : 'Add another parent';

  const make = async () => {
    body.replaceChildren(h('div', { class: 'spinner', 'aria-hidden': 'true' }));
    try {
      const inv = await createInvite(s.familyId, s.devices, role);
      if (stopped) return;
      const url = `${location.origin}/pair#${inv.code}`;
      const countdown = h('span', { class: 'mono' });
      const tick = () => {
        const left = Math.max(0, Math.round((inv.expiresAt - Date.now()) / 1000));
        countdown.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        if (left === 0) {
          clearInterval(timer);
          body.replaceChildren(h('p', { class: 'lede' }, 'This code has expired.'), h('button', { class: 'btn primary', type: 'button', onclick: () => void make() }, 'Make a new code'));
        }
      };
      timer = window.setInterval(tick, 1000);
      tick();
      body.replaceChildren(
        h('div', { class: 'pair-grid' },
          h('div', { class: 'qr-wrap' }, qrCanvas(url, 260)),
          role === 'baby'
            ? h('ol', { class: 'steps' },
                h('li', {}, 'On the baby’s tablet or phone, open ', h('strong', {}, location.host), ' and tap ', h('strong', {}, 'This is for my baby'), '.'),
                h('li', {}, 'Hold this phone up to it, so this code shows in its camera picture.'),
                h('li', {}, 'Give it a name, then come back here and tap ', h('strong', {}, 'Allow'), '.'),
              )
            : h('ol', { class: 'steps' },
                h('li', {}, 'On the other parent’s phone, open ', h('strong', {}, location.host), ' and tap ', h('strong', {}, 'I’m a parent'), ', then ', h('strong', {}, 'Yes, join them'), '.'),
                h('li', {}, 'Point that phone at this code.'),
                h('li', {}, 'Come back here and tap ', h('strong', {}, 'Allow'), '.'),
              ),
        ),
        h('div', { class: 'manual' },
          h('p', {}, 'No camera? Type this code on the other device instead:'),
          h('p', { class: 'code' }, formatCode(inv.code)),
        ),
        h('p', { class: 'hint' }, 'Code works for ', countdown, '. Don’t share it: anyone with it could ask to join.'),
      );
    } catch (e) {
      body.replaceChildren(h('p', { class: 'error' }, (e as Error).message), h('button', { class: 'btn primary', type: 'button', onclick: () => void make() }, 'Try again'));
    }
  };

  const approvals = h('div');
  const refreshApprovals = async () => {
    const box = await approvalsBox(s);
    approvals.replaceChildren(box);
    if (box.childElementCount) clearInterval(timer);
  };

  mount(h('div', { class: 'page' },
    topBar(title, '#'),
    h('main', { class: 'screen narrow-wide' },
      h('h1', {}, title),
      approvals,
      body,
    ),
  ));
  void make();
  void refreshApprovals();
  const unsub = s.sig.on((m) => { if (m.t === 'invite-claimed' || m.t === 'devices-changed') void refreshApprovals(); });
  return () => { stopped = true; clearInterval(timer); unsub(); };
}

// ---------- settings ----------
export function showSettings(s: Session): Cleanup {
  const list = h('div', { class: 'list' });

  const render = () => {
    list.replaceChildren(...s.devices.map((d) => deviceRow(s, d)));
  };

  const leave = async () => {
    const parents = s.devices.filter((d) => d.role === 'parent');
    if (parents.length <= 1) { toast('This is the only parent device. To stop using Peekaboo, delete the family below.'); return; }
    if (!(await confirmDialog({ title: 'Remove this device?', body: 'It will stop being able to watch. You can add it again later with a new code.', confirm: 'Remove', danger: true }))) return;
    try { await api.remove(s.identity.id); await forgetDevice(); location.href = '/'; } catch (e) { toast((e as Error).message); }
  };

  const nuke = async () => {
    if (!(await confirmDialog({ title: 'Delete your family?', body: 'Every device will be disconnected and all data on our server for your family is deleted. This can’t be undone.', confirm: 'Delete everything', danger: true }))) return;
    try { await api.deleteFamily(); await forgetDevice(); location.href = '/'; } catch (e) { toast((e as Error).message); }
  };

  mount(h('div', { class: 'page' },
    topBar('Settings', '#'),
    h('main', { class: 'screen narrow-wide' },
      h('h1', {}, 'Settings'),
      h('section', { class: 'stack' },
        h('div', { class: 'row between' }, h('h2', {}, 'Family devices'), h('a', { class: 'btn ghost small', href: '#add-parent' }, icon('plus', 'icon small'), 'Add a parent')),
        list,
      ),
      h('section', { class: 'stack' },
        h('h2', {}, 'Privacy and security'),
        h('ul', { class: 'facts' },
          h('li', {}, 'Video, sound and controls travel directly between your devices, encrypted end to end.'),
          h('li', {}, 'Each device has its own key that never leaves it. New devices need a parent’s approval.'),
          h('li', {}, 'Our server only passes connection messages between your devices. It stores device names and public keys, nothing else.'),
          h('li', {}, 'Nothing is recorded.'),
        ),
      ),
      h('section', { class: 'stack danger-zone' },
        h('h2', {}, 'Leave'),
        h('div', { class: 'row' },
          h('button', { class: 'btn ghost', type: 'button', onclick: () => void leave() }, 'Remove this device'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => void nuke() }, 'Delete family and all data'),
        ),
      ),
    ),
  ));
  render();
  return s.subscribe(render);
}

function deviceRow(s: Session, d: FamilyDevice): HTMLElement {
  const isMe = d.id === s.identity.id;
  const online = s.online.has(d.id);
  const rename = async () => {
    const input = h('input', { value: d.name, maxlength: 40, 'aria-label': 'New name' });
    const row = h('form', { class: 'row grow' }, input, h('button', { class: 'btn primary small', type: 'submit' }, 'Save'));
    row.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api.rename(d.id, input.value.trim()); await s.refresh(); } catch (ex) { toast((ex as Error).message); }
    });
    nameEl.replaceWith(row);
    input.focus();
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: `Remove ${d.name}?`, body: 'It is disconnected at once and can’t watch or be watched until added again.', confirm: 'Remove', danger: true }))) return;
    try { await api.remove(d.id); await s.refresh(); toast(`${d.name} removed.`); } catch (e) { toast((e as Error).message); }
  };
  const nameEl = h('div', { class: 'device-name' },
    h('strong', {}, d.name, isMe ? ' (this device)' : ''),
    h('small', {}, `${d.role === 'baby' ? 'Baby screen' : 'Parent'} · ${!d.trusted ? 'not verified' : online ? 'online' : `last seen ${timeAgo(d.lastSeen)}`}`),
  );
  return h('div', { class: 'device-row' },
    icon(d.role === 'baby' ? 'tablet' : 'phone'),
    nameEl,
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost small', type: 'button', onclick: () => void rename() }, 'Rename'),
      isMe ? null : h('button', { class: 'btn ghost small', type: 'button', onclick: () => void remove() }, 'Remove'),
    ),
  );
}
