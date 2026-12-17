// Pairing the way the phone app does it: reading QR codes, working out what a code means, and the
// live connection. Every device is an in-memory phone with its own key and tokens.
import { describe, expect, it } from 'vitest';
import { formatCode, randomId } from '../src/shared/crypto.js';
import { api } from '../src/client/lib/api.js';
import { approveClaim, createFamily, createInvite, joinFamily, loadIdentity, openInvite, resolveTrust, reviewClaims } from '../src/client/lib/identity.js';
import { codeFromQr } from '../src/client/lib/pair-link.js';
import { routePairing } from '../src/client/lib/pairing.js';
import { Session } from '../src/client/lib/session.js';
import { completeSignIn } from '../src/client/lib/sign-in.js';
import { BABY, PASSWORD, useServer } from './helpers.js';
import { phone } from './phone.js';

useServer();

const ORIGIN = 'https://peekaboo.example.com';

describe('reading a pairing code from a QR code', () => {
  const code = 'ABCD2345WXYZ';
  it('takes a pair or join link on this site, and a bare code', () => {
    expect(codeFromQr(`${ORIGIN}/pair#${code}`, ORIGIN)).toEqual({ code });
    expect(codeFromQr(`${ORIGIN}/join#${formatCode(code)}`, ORIGIN)).toEqual({ code });
    expect(codeFromQr(` ${formatCode(code)} `, ORIGIN)).toEqual({ code });
  });
  it('refuses a link to another site, and anything that is not a code', () => {
    expect(codeFromQr(`https://evil.example.net/pair#${code}`, ORIGIN)).toEqual({ error: 'other-site' });
    expect(codeFromQr(`${ORIGIN}/guest#${code}`, ORIGIN)).toEqual({ error: 'not-peekaboo' });
    expect(codeFromQr(`${ORIGIN}/pair`, ORIGIN)).toEqual({ error: 'not-peekaboo' });
    expect(codeFromQr('hello', ORIGIN)).toEqual({ error: 'not-peekaboo' });
  });
});

/** A parent phone with its own account, signed in and trusted in a new family. */
async function parentPhone(name = 'Parent phone') {
  const p = phone();
  const email = `pair-${randomId(6)}@example.com`.toLowerCase();
  await api.signup({ email, name: 'Sam', password: PASSWORD });
  await completeSignIn(name, BABY);
  return { ...p, email };
}

/** Closes the live connection and waits until the server has seen it go (before the test server shuts down). */
async function hangUp(session: Session): Promise<void> {
  if (!session.sig.up) await new Promise<void>((resolve) => { const off = session.sig.on((m) => { if (m.t === 'connection' && m.up) { off(); resolve(); } }); setTimeout(resolve, 2000); });
  const down = new Promise<void>((resolve) => session.sig.on((m) => { if (m.t === 'connection' && !m.up) resolve(); }));
  session.close();
  await down;
  await new Promise((r) => setTimeout(r, 50));
}

/** What a device knows about itself and its family right now. */
async function self() {
  const me = await api.me();
  const identity = (await loadIdentity())!;
  return { me, identity, devices: await resolveTrust(me, identity) };
}

describe('what a code means for a phone', () => {
  it('a new baby screen with no parents can be adopted by a signed-in parent', async () => {
    const baby = phone();
    await createFamily('Nursery', 'baby');
    const b = await self();
    const { code } = await createInvite(b.me.device.familyId, b.devices, 'parent');

    await parentPhone().then((p) => p.use());
    const { me, identity } = await self();
    const session = await Session.create(identity, me);
    try {
      expect(await routePairing(await openInvite(code), me, session)).toBe('adopt');
    } finally { await hangUp(session); }
    baby.use();
  });

  it('a code from nobody\'s family means join, when this device is not signed in', async () => {
    const baby = phone();
    await createFamily('Nursery', 'baby');
    const b = await self();
    const { code } = await createInvite(b.me.device.familyId, b.devices, 'parent');
    phone(); // a phone that has not signed in
    expect(await routePairing(await openInvite(code), null)).toBe('join');
    baby.use();
  });

  it('a second phone on the same account is vouched for to the baby screen, which can then endorse it', async () => {
    // Family: parent phone 1 + a baby screen it approved.
    const first = await parentPhone('First phone');
    const f = await self();
    const invite = await createInvite(f.me.device.familyId, f.devices, 'baby');
    const baby = phone();
    await joinFamily(await openInvite(invite.code), 'Nursery');
    first.use();
    const claim = (await reviewClaims()).find((c) => c.verified)!;
    await approveClaim(f.identity, f.me.device.familyId, claim.claim);

    // The baby screen shows a code for parents.
    baby.use();
    const b = await self();
    expect(b.me.device.approved).toBe(true);
    const { code } = await createInvite(b.me.device.familyId, b.devices, 'parent');

    // The same account signs in on a second phone, which scans that code.
    const second = phone();
    await api.login({ email: first.email, password: PASSWORD });
    await completeSignIn('Second phone');
    const s = await self();
    expect(s.me.device.familyId).toBe(b.me.device.familyId);
    const session = await Session.create(s.identity, s.me);
    try {
      expect(await routePairing(await openInvite(code), s.me, session)).toBe('same');
    } finally { await hangUp(session); }

    // The baby screen now sees the second phone's proof of holding the code.
    baby.use();
    const seen = (await reviewClaims()).find((c) => c.claim.device.id === s.identity.id);
    expect(seen?.verified).toBe(true);
    second.use();
  });

  it('another family\'s parent invite offers a move, and a baby invite from a parent is not for a parent', async () => {
    const owner = await parentPhone();
    const o = await self();
    const asParent = await createInvite(o.me.device.familyId, o.devices, 'parent');
    const asBaby = await createInvite(o.me.device.familyId, o.devices, 'baby');

    await parentPhone('Other phone').then((p) => p.use());
    const { me, identity } = await self();
    const session = await Session.create(identity, me);
    try {
      expect(await routePairing(await openInvite(asParent.code), me, session)).toBe('move');
      expect(await routePairing(await openInvite(asBaby.code), me, session)).toBe('other');
    } finally { await hangUp(session); }
    owner.use();
  });
});

describe('the live connection from a phone', () => {
  it('connects with the token as a header and hears who is online', async () => {
    const p = await parentPhone();
    p.use();
    const { me, identity } = await self();
    const session = await Session.create(identity, me);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('no presence message')), 3000);
        const done = () => { if (session.online.has(identity.id)) { clearTimeout(timer); resolve(); } };
        session.subscribe(done);
        done();
      });
      expect(session.sig.up).toBe(true);
    } finally { await hangUp(session); }
  });
});
