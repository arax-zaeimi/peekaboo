import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { b64u, generateDeviceKey, guestFragment, guestSecretFrom, inviteKeys, mac, newInviteCode, randomId, sign, statements, verify } from '../src/shared/crypto.js';
import { guestMaySend, type GuestOpenResponse, type MeResponse } from '../src/shared/protocol.js';
import { ageOf, percentile, summarize, valueAtZ, type Entry } from '../src/shared/care.js';
import { VACCINE_SCHEDULE, MILESTONES } from '../src/shared/care-content.js';
import { totpNow, verifyGoogleIdToken, passwordProblem, agentLabel } from '../src/server/auth.js';
import { Store } from '../src/server/db.js';
import { Vault } from '../src/server/vault.js';
import { loadConfig } from '../src/server/config.js';
import { BABY, Client, PASSWORD, TEST_KEY, base, newFamily, newParent, pair, srv, useServer } from './helpers.js';

useServer();

const login = async (c: Client, email: string, password = PASSWORD) => c.req('POST', '/api/auth/login', { email, password });

async function secondPhone(email: string, name = 'Second phone') {
  const c = await new Client().init();
  expect((await login(c, email)).status).toBe(200);
  const r = await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name });
  expect(r.status).toBe(200);
  return c;
}

describe('accounts', () => {
  it('refuses weak passwords and a second account with the same email', async () => {
    const c = await new Client().init();
    expect((await c.req('POST', '/api/auth/signup', { email: 'weak@example.com', name: 'A', password: 'short' })).status).toBe(400);
    expect((await c.req('POST', '/api/auth/signup', { email: 'weak@example.com', name: 'A', password: 'password123' })).status).toBe(400);
    expect((await c.req('POST', '/api/auth/signup', { email: 'weak@example.com', name: 'A', password: 'weak@example.com!!' })).status).toBe(400);
    const { email } = await newParent();
    const again = await new Client().init();
    expect((await again.req('POST', '/api/auth/signup', { email, name: 'B', password: PASSWORD })).status).toBe(409);
    expect(passwordProblem('a quiet morning walk', 'x@y.z')).toBeNull();
  });

  it('gives a recovery code at sign-up and returns the same error for unknown and wrong logins', async () => {
    const c = await new Client().init();
    const r = await c.req('POST', '/api/auth/signup', { email: 'rc@example.com', name: 'Rae', password: PASSWORD });
    expect(r.data.recoveryCode).toMatch(/^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/);
    const x = await new Client().init();
    const unknown = await login(x, 'nobody@example.com');
    const wrong = await login(x, 'rc@example.com', 'not the password');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.data.error).toBe(wrong.data.error);
  });

  it('cannot spend a ticket without signing in, and asks for the baby when there is no family yet', async () => {
    const c = await new Client().init();
    expect((await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name: 'Phone' })).status).toBe(401);
    await c.req('POST', '/api/auth/signup', { email: `nb-${randomId(4)}@example.com`.toLowerCase(), name: 'Nia', password: PASSWORD });
    expect((await c.req('GET', '/api/auth/ticket')).data.hasFamily).toBe(false);
    expect((await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name: 'Phone' })).status).toBe(400);
    expect((await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name: 'Phone', baby: BABY })).status).toBe(200);
    // The ticket is single use.
    const d = await new Client().init();
    d.jar = new Map(c.jar);
    expect((await d.req('POST', '/api/auth/complete', { pub: d.key.pub, name: 'Phone' })).status).toBe(401);
  });

  it('locks an account for a while after repeated wrong passwords', async () => {
    const { email } = await newParent();
    const c = await new Client().init();
    for (let i = 0; i < 5; i++) expect((await login(c, email, 'wrong password ' + i)).status).toBe(401);
    expect((await login(c, email)).status).toBe(429);
  });

  it('signs a second phone into the family and tells the other parents', async () => {
    const { parent, email, familyId } = await newParent();
    const p = await parent.ws();
    const told = p.next('new-sign-in');
    const phone = await secondPhone(email);
    expect(await told).toEqual({ t: 'new-sign-in', deviceId: phone.key.id });
    const me = (await phone.req<MeResponse>('GET', '/api/me')).data;
    expect(me.device).toMatchObject({ role: 'parent', approved: true, familyId });
    expect(me.account).toMatchObject({ email, hasPassword: true, twoStep: false });
    expect(me.device.expiresAt).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    // Its camera approval still comes only from a family device's signature.
    expect(me.devices.find((d) => d.id === phone.key.id)!.endorsements).toHaveLength(0);
    p.ws.close();
  });

  it('keeps a device and its camera approval when the same phone signs out and back in', async () => {
    const { parent, email, familyId } = await newParent();
    const phone = await secondPhone(email);
    const sig = await sign(parent.key.privateKey, statements.endorse(familyId, phone.key.id, phone.key.pub, 'parent'));
    expect((await parent.req('POST', '/api/endorse', { deviceId: phone.key.id, sig })).status).toBe(200);
    expect((await phone.req('POST', '/api/auth/logout', {})).status).toBe(200);
    expect((await phone.req('GET', '/api/me')).status).toBe(401);
    expect((await login(phone, email)).status).toBe(200);
    expect((await phone.req('POST', '/api/auth/complete', { pub: phone.key.pub, name: 'Second phone' })).data.newDevice).toBe(false);
    const me = (await phone.req<MeResponse>('GET', '/api/me')).data;
    expect(me.devices.find((d) => d.id === phone.key.id)!.endorsements[0]!.signer).toBe(parent.key.id);
  });

  it('two-step codes: set up, required at sign-in, and not reusable', async () => {
    const { parent, email } = await newParent();
    const start = await parent.req('POST', '/api/account/two-step/start', {});
    expect(start.data.uri).toContain('otpauth://totp/');
    const early = totpNow(start.data.secret, Date.now() - 30_000);
    expect((await parent.req('POST', '/api/account/two-step/confirm', { code: early })).status).toBe(200);

    const c = await new Client().init();
    expect((await login(c, email)).data.twoStep).toBe(true);
    expect((await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name: 'Phone' })).status).toBe(401);
    expect((await c.req('POST', '/api/auth/two-step', { code: '000000' })).status).toBe(401);
    // The code used to switch it on (an earlier step) is spent.
    expect((await c.req('POST', '/api/auth/two-step', { code: early })).status).toBe(401);
    expect((await c.req('POST', '/api/auth/two-step', { code: totpNow(start.data.secret) })).status).toBe(200);
    expect((await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name: 'Phone' })).status).toBe(200);
    // The secret is stored encrypted.
    const row = srv.store.accountByEmail(email)!;
    expect(row.totp).not.toContain(start.data.secret);
  });

  it('recovery code resets the password, turns two-step off, and signs out everywhere', async () => {
    const c = await new Client().init();
    const email = `rec-${randomId(4)}@example.com`.toLowerCase();
    const { data } = await c.req('POST', '/api/auth/signup', { email, name: 'Rex', password: PASSWORD });
    await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name: 'Phone', baby: BABY });
    const other = await secondPhone(email);
    const x = await new Client().init();
    expect((await x.req('POST', '/api/auth/recover', { email, recoveryCode: 'AAAAA-AAAAA-AAAAA-AAAAA', password: 'brand new password' })).status).toBe(401);
    srv.store.updateAccount(srv.store.accountByEmail(email)!.id, { google_sub: 'someone-elses-google' });
    const r = await x.req('POST', '/api/auth/recover', { email, recoveryCode: data.recoveryCode.toLowerCase(), password: 'brand new password' });
    expect(r.status).toBe(200);
    expect(srv.store.accountByEmail(email)!.google_sub).toBeNull();
    expect(r.data.recoveryCode).not.toBe(data.recoveryCode);
    expect((await c.req('GET', '/api/me')).status).toBe(401);
    expect((await other.req('GET', '/api/me')).status).toBe(401);
    expect((await login(x, email)).status).toBe(401);
    expect((await login(x, email, 'brand new password')).status).toBe(200);
    // The old code is used up.
    expect((await x.req('POST', '/api/auth/recover', { email, recoveryCode: data.recoveryCode, password: 'another new password' })).status).toBe(401);
  });

  it('changing the password signs out the account on other devices', async () => {
    const { parent, email } = await newParent();
    const other = await secondPhone(email);
    expect((await parent.req('POST', '/api/account/password', { current: 'wrong one here', password: 'a different secret' })).status).toBe(401);
    expect((await parent.req('POST', '/api/account/password', { current: PASSWORD, password: 'a different secret' })).status).toBe(200);
    expect((await other.req('GET', '/api/me')).status).toBe(401);
    expect((await parent.req('GET', '/api/me')).status).toBe(200);
  });

  it('links a parent phone that joined by scanning to a new account', async () => {
    const { parent: baby, familyId } = await newFamily('Tablet', 'baby');
    const { dev: phone } = await pair(baby, familyId, 'parent', 'Dad phone', 'baby');
    expect((await phone.req<MeResponse>('GET', '/api/me')).data.account).toBeNull();
    await phone.req('POST', '/api/auth/signup', { email: `link-${randomId(4)}@example.com`.toLowerCase(), name: 'Dad', password: PASSWORD });
    expect((await phone.req('POST', '/api/auth/complete', { pub: phone.key.pub, name: 'Dad phone' })).status).toBe(200);
    const me = (await phone.req<MeResponse>('GET', '/api/me')).data;
    expect(me.device.familyId).toBe(familyId);
    expect(me.account?.name).toBe('Dad');
  });

  it('deleting the last parent account erases the family', async () => {
    const { parent, email, familyId } = await newParent();
    expect((await parent.req('POST', '/api/account/delete', { email: 'other@example.com', password: PASSWORD })).status).toBe(400);
    expect((await parent.req('POST', '/api/account/delete', { email, password: PASSWORD })).status).toBe(200);
    expect(srv.store.babies(familyId)).toHaveLength(0);
    expect(srv.store.accountByEmail(email)).toBeUndefined();
  });

  it('labels devices coarsely and never stores the full browser string', () => {
    expect(agentLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Chrome on Android');
    expect(agentLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iPhone');
  });
});

describe('sessions', () => {
  it('ends sign-ins after the family\'s chosen time, and slides forward with use', async () => {
    const { parent, email } = await newParent();
    const phone = await secondPhone(email);
    const s = await parent.req('POST', '/api/settings', { sessionDays: 1, guestMinutes: 60, ai: false });
    expect(s.status).toBe(200);
    const me = (await phone.req<MeResponse>('GET', '/api/me')).data;
    expect(me.device.expiresAt!).toBeLessThanOrEqual(Date.now() + 86_400_000 + 1000);
    // Time passes: the sign-in has ended.
    srv.store.db.prepare('UPDATE devices SET expires_at = ? WHERE id = ?').run(Date.now() - 1, phone.key.id);
    expect((await phone.req('GET', '/api/me')).status).toBe(401);
  });

  it('lets a parent end another parent\'s session and all other sessions', async () => {
    const { parent, email } = await newParent();
    const a = await secondPhone(email, 'Phone A');
    const b = await secondPhone(email, 'Phone B');
    const ws = await a.ws();
    const closed = new Promise<number>((r) => ws.ws.on('close', (code) => r(code)));
    expect((await parent.req('POST', '/api/devices/sign-out', { deviceId: a.key.id })).status).toBe(200);
    expect(await closed).toBe(4002); // signed out, not removed: it keeps its key
    expect((await a.req('GET', '/api/me')).status).toBe(401);
    expect((await parent.req('POST', '/api/sessions/end-others', {})).data.ended).toBeGreaterThanOrEqual(1);
    expect((await b.req('GET', '/api/me')).status).toBe(401);
    expect((await parent.req('GET', '/api/me')).status).toBe(200);
  });

  it('only parents change settings or sessions', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    expect((await baby.req('POST', '/api/settings', { sessionDays: 90, guestMinutes: 60, ai: true })).status).toBe(403);
    expect((await baby.req('POST', '/api/sessions/end-others', {})).status).toBe(403);
    expect((await parent.req('POST', '/api/settings', { sessionDays: 3, guestMinutes: 60, ai: true })).status).toBe(400);
  });
});

/** A parent shares a baby screen with a guest, the way the app does. */
async function share(parent: Client, familyId: string, baby: Client, minutes = 60, opts: { expiresAt?: number; badSig?: boolean; allow?: string[]; signedAllow?: string[] } = {}) {
  const kp = await crypto.webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pub = b64u(await crypto.webcrypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.webcrypto.subtle.exportKey('jwk', kp.privateKey);
  const id = (await import('../src/shared/crypto.js')).fingerprint;
  const guestId = await id(pub);
  const expiresAt = opts.expiresAt ?? Date.now() + minutes * 60_000;
  const signer = opts.badSig ? (await generateDeviceKey()).privateKey : parent.key.privateKey;
  const sig = await sign(signer, statements.guest(familyId, guestId, pub, expiresAt, opts.signedAllow ?? opts.allow ?? []));
  const { lookupId, macKey } = await inviteKeys('guest/' + jwk.d);
  const roster = [{ id: baby.key.id, pub: baby.key.pub, role: 'baby' as const }, { id: parent.key.id, pub: parent.key.pub, role: 'parent' as const }];
  const rosterMac = await mac(macKey, statements.roster(familyId, 'guest', roster));
  const r = await parent.req('POST', '/api/shares', { lookupId, pub, sig, label: 'Grandma', minutes, expiresAt, roster, rosterMac, ...(opts.allow ? { allow: opts.allow } : {}) });
  return { r, lookupId, guestId, pub };
}

describe('guest links', () => {
  it('carries what the parent allowed, only as signed', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const s = await share(parent, familyId, baby, 60, { allow: ['talk', 'screen'] });
    expect(s.r.status).toBe(200);
    const open = await new Client().req<GuestOpenResponse>('POST', '/api/guest/open', { lookupId: s.lookupId });
    expect(open.data.allow).toEqual(['screen', 'talk']);
    // The baby screen sees the list next to the parent's signature, and checks the two match.
    const seen = (await baby.req<MeResponse>('GET', '/api/me')).data.devices.find((d) => d.id === s.guestId)!;
    expect(seen.allow).toEqual(['screen', 'talk']);
    const g = seen.endorsements[0]!;
    expect(await verify(parent.key.pub, statements.guest(familyId, s.guestId, seen.pub, seen.expiresAt!, seen.allow), g.sig)).toBe(true);
    expect(await verify(parent.key.pub, statements.guest(familyId, s.guestId, seen.pub, seen.expiresAt!, ['screen', 'talk', 'photo']), g.sig)).toBe(false);
    expect(await verify(parent.key.pub, statements.guest(familyId, s.guestId, seen.pub, seen.expiresAt!), g.sig)).toBe(false);
    expect((await parent.req<{ shares: { allow: string[] }[] }>('GET', '/api/shares')).data.shares[0]!.allow).toEqual(['screen', 'talk']);
  });

  it('can let a guest use Show me, only when the parent signed it', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const all = await share(parent, familyId, baby, 60, { allow: ['show', 'talk', 'photo', 'screen'] });
    expect(all.r.status).toBe(200);
    expect((await new Client().req<GuestOpenResponse>('POST', '/api/guest/open', { lookupId: all.lookupId })).data.allow).toEqual(['photo', 'screen', 'show', 'talk']);
    expect((await share(parent, familyId, baby, 60, { allow: ['show'], signedAllow: ['talk'] })).r.status).toBe(400);
  });

  it('refuses permissions the parent did not sign, unknown ones, and repeats', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    expect((await share(parent, familyId, baby, 60, { allow: ['photo'], signedAllow: [] })).r.status).toBe(400);
    expect((await share(parent, familyId, baby, 60, { allow: ['admin'] })).r.status).toBe(400);
    expect((await share(parent, familyId, baby, 60, { allow: ['talk', 'talk'] })).r.status).toBe(400);
    const plain = await share(parent, familyId, baby);
    expect(plain.r.status).toBe(200);
    expect((await new Client().req<GuestOpenResponse>('POST', '/api/guest/open', { lookupId: plain.lookupId })).data.allow).toEqual([]);
  });

  it('lets a guest send only the commands its link allows', () => {
    expect(guestMaySend([], { type: 'scene' })).toBe(false);
    expect(guestMaySend(['screen'], { type: 'scene' })).toBe(true);
    expect(guestMaySend(['screen'], { type: 'volume' })).toBe(true);
    expect(guestMaySend(['screen'], { type: 'age' })).toBe(false);
    expect(guestMaySend(['screen', 'talk', 'photo'], { type: 'show-parent' })).toBe(false);
    expect(guestMaySend(['show'], { type: 'show-parent' })).toBe(true);
    expect(guestMaySend(['screen', 'talk', 'photo', 'show'], { type: 'camera' })).toBe(false);
    expect(guestMaySend(['screen', 'talk', 'photo', 'show'], { type: 'age' })).toBe(false);
    expect(guestMaySend(['screen'], { type: 'photo' })).toBe(false);
    expect(guestMaySend(['screen', 'talk'], { type: 'song' })).toBe(false);
    expect(guestMaySend(['songs'], { type: 'song' })).toBe(true);
    expect(guestMaySend(['songs'], { type: 'scene' })).toBe(false);
    expect(guestMaySend(['photo'], { type: 'photo' })).toBe(true);
    // A guest who may talk also quiets the baby screen's sounds while talking.
    expect(guestMaySend(['talk'], { type: 'talk' })).toBe(true);
    expect(guestMaySend(['show'], { type: 'talk' })).toBe(true);
    expect(guestMaySend(['screen', 'photo'], { type: 'talk' })).toBe(false);
  });

  it('lets a guest see, add and play songs only when the link allows songs', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const file = Buffer.concat([Buffer.from('ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000'), Buffer.alloc(500, 7)]);
    const put = (g: Client, title: string) => fetch(`${base}/api/songs/upload?title=${title}`, { method: 'PUT', headers: { origin: base, cookie: g.cookie, 'content-type': 'audio/mpeg' }, body: file });
    const open = async (allow: string[]) => {
      const s = await share(parent, familyId, baby, 60, { allow });
      const g = new Client();
      await g.req('POST', '/api/guest/open', { lookupId: s.lookupId });
      return g;
    };

    const no = await open(['screen']);
    expect((await no.req('GET', '/api/songs')).status).toBe(403);
    expect((await put(no, 'Nope')).status).toBe(403);

    const yes = await open(['songs']);
    expect((await yes.req('GET', '/api/songs')).status).toBe(200);
    const up = await put(yes, 'Hello');
    expect(up.status).toBe(200);
    const { song } = await up.json() as { song: { id: string } };
    expect((await fetch(`${base}/api/songs/audio?id=${song.id}`, { headers: { cookie: yes.cookie } })).status).toBe(200);
    expect((await fetch(`${base}/api/songs/audio?id=${song.id}`, { headers: { cookie: no.cookie } })).status).toBe(403);
    // A guest can add and play, but not remove or rename.
    expect((await yes.req('POST', '/api/songs/delete', { id: song.id })).status).toBe(403);
    expect((await yes.req('POST', '/api/songs/rename', { id: song.id, title: 'x' })).status).toBe(403);
    expect((await parent.req('GET', '/api/songs')).data.songs).toHaveLength(1);
  });

  it('lets a guest watch one baby screen, and nothing else', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const s = await share(parent, familyId, baby);
    expect(s.r.status).toBe(200);
    const guest = new Client();
    const open = await guest.req<GuestOpenResponse>('POST', '/api/guest/open', { lookupId: s.lookupId });
    expect(open.status).toBe(200);
    expect(open.data.guest.id).toBe(s.guestId);
    expect(open.data.roster.map((x) => x.id)).toContain(baby.key.id);
    const me = (await guest.req<MeResponse>('GET', '/api/me')).data;
    expect(me.device.role).toBe('guest');
    expect(me.devices.map((d) => d.id).sort()).toEqual([baby.key.id, s.guestId].sort());
    expect(me.account).toBeNull();
    expect(me.settings).toBeNull();
    // A guest can't see records, invite, approve, or manage anything.
    expect((await guest.req('GET', '/api/babies')).status).toBe(403);
    expect((await guest.req('POST', '/api/invites', { lookupId: s.lookupId, role: 'parent', roster: [], rosterMac: 'a'.repeat(43) })).status).toBe(403);
    expect((await guest.req('POST', '/api/devices/remove', { deviceId: parent.key.id })).status).toBe(403);
    expect((await guest.req('GET', '/api/ice')).status).toBe(200);
  });

  it('relays a guest\'s signals only to its baby screen', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const s = await share(parent, familyId, baby);
    const guest = new Client();
    await guest.req('POST', '/api/guest/open', { lookupId: s.lookupId });
    const g = await guest.ws(), b = await baby.ws(), p = await parent.ws();
    const got = b.next('signal');
    g.ws.send(JSON.stringify({ t: 'signal', to: baby.key.id, data: { k: 'hangup', session: 'guestsess' } }));
    expect(await got).toMatchObject({ from: s.guestId });
    g.ws.send(JSON.stringify({ t: 'signal', to: parent.key.id, data: { k: 'hangup', session: 'toparent1' } }));
    await new Promise((r) => setTimeout(r, 150));
    expect(p.inbox.some((m) => m.t === 'signal')).toBe(false);
    // Tracker changes are not announced to guests.
    await parent.req('POST', '/api/babies', { profile: { ...BABY, name: 'Twin' } });
    await new Promise((r) => setTimeout(r, 100));
    expect(g.inbox.some((m) => m.t === 'care-changed')).toBe(false);
    [g, b, p].forEach((x) => x.ws.close());
  });

  it('ends a link when a parent revokes it, or when its time is up', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const s = await share(parent, familyId, baby);
    const guest = new Client();
    await guest.req('POST', '/api/guest/open', { lookupId: s.lookupId });
    const g = await guest.ws();
    const closed = new Promise<number>((r) => g.ws.on('close', (code) => r(code)));
    expect((await parent.req('GET', '/api/shares')).data.shares).toHaveLength(1);
    expect((await parent.req('POST', '/api/shares/revoke', { deviceId: s.guestId })).status).toBe(200);
    expect(await closed).toBe(4001);
    expect((await guest.req('GET', '/api/me')).status).toBe(401);
    expect((await new Client().req('POST', '/api/guest/open', { lookupId: s.lookupId })).status).toBe(404);

    const s2 = await share(parent, familyId, baby, 15);
    const late = new Client();
    await late.req('POST', '/api/guest/open', { lookupId: s2.lookupId });
    srv.store.db.prepare('UPDATE devices SET expires_at = ? WHERE id = ?').run(Date.now() - 1, s2.guestId);
    srv.store.db.prepare('UPDATE shares SET expires_at = ? WHERE device_id = ?').run(Date.now() - 1, s2.guestId);
    expect((await late.req('GET', '/api/me')).status).toBe(401);
  });

  it('refuses links with a forged signature or a wrong end time', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    expect((await share(parent, familyId, baby, 60, { badSig: true })).r.status).toBe(400);
    expect((await share(parent, familyId, baby, 15, { expiresAt: Date.now() + 30 * 86_400_000 })).r.status).toBe(400);
    const stranger = await newFamily('Other tablet', 'baby');
    expect((await share(parent, familyId, stranger.parent)).r.status).toBe(400);
  });
});

describe('vouching for a signed-in phone', () => {
  /** The baby screen shows a parent invite, the way its "add a phone" code does. */
  async function babyInvite(baby: Client, familyId: string) {
    const code = (await import('../src/shared/crypto.js')).newInviteCode();
    const { lookupId, macKey } = await inviteKeys(code);
    const roster = [{ id: baby.key.id, pub: baby.key.pub, role: 'baby' as const }];
    const rosterMac = await mac(macKey, statements.roster(familyId, 'parent', roster));
    expect((await baby.req('POST', '/api/invites', { lookupId, role: 'parent', roster, rosterMac })).status).toBe(200);
    return { lookupId, macKey };
  }

  it('lets a signed-in parent phone ask a baby screen to trust it by scanning its code', async () => {
    const { parent, familyId, email } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const phone = await secondPhone(email);
    const inv = await babyInvite(baby, familyId);
    const joinMac = await mac(inv.macKey, statements.join(inv.lookupId, phone.key.id, phone.key.pub, 'parent'));
    const b = await baby.ws();
    const told = b.next('invite-claimed');
    expect((await phone.req('POST', '/api/invites/vouch', { lookupId: inv.lookupId, joinMac })).status).toBe(200);
    await told;
    const pending = (await baby.req('GET', '/api/invites/pending')).data.claims as { device: { id: string }; joinMac: string }[];
    expect(pending.find((c) => c.device.id === phone.key.id)?.joinMac).toBe(joinMac);
    // Once the baby screen endorses it, it is no longer pending.
    const sig = await sign(baby.key.privateKey, statements.endorse(familyId, phone.key.id, phone.key.pub, 'parent'));
    expect((await baby.req('POST', '/api/endorse', { deviceId: phone.key.id, sig })).status).toBe(200);
    expect((await baby.req('GET', '/api/invites/pending')).data.claims).toHaveLength(0);
    // A code can be used only once.
    expect((await phone.req('POST', '/api/invites/vouch', { lookupId: inv.lookupId, joinMac })).status).toBe(404);
    b.ws.close();
  });

  it('refuses vouching from another family, from a baby screen, or for a baby-screen invite', async () => {
    const { parent, familyId } = await newParent();
    const { dev: baby } = await pair(parent, familyId, 'baby');
    const inv = await babyInvite(baby, familyId);
    const joinMac = 'a'.repeat(43);
    const other = await newParent();
    expect((await other.parent.req('POST', '/api/invites/vouch', { lookupId: inv.lookupId, joinMac })).status).toBe(404);
    expect((await baby.req('POST', '/api/invites/vouch', { lookupId: inv.lookupId, joinMac })).status).toBe(403);
    // An invite for a new baby screen can't be claimed by an existing phone.
    const code = (await import('../src/shared/crypto.js')).newInviteCode();
    const k = await inviteKeys(code);
    const roster = [{ id: parent.key.id, pub: parent.key.pub, role: 'parent' as const }];
    const rosterMac = await mac(k.macKey, statements.roster(familyId, 'baby', roster));
    expect((await parent.req('POST', '/api/invites', { lookupId: k.lookupId, role: 'baby', roster, rosterMac })).status).toBe(200);
    expect((await parent.req('POST', '/api/invites/vouch', { lookupId: k.lookupId, joinMac })).status).toBe(404);
  });
});

describe('baby screens and guests', () => {
  it('a baby screen sees only the guests that may watch it', async () => {
    const { parent, familyId } = await newParent();
    const { dev: one } = await pair(parent, familyId, 'baby', 'Nursery');
    const { dev: two } = await pair(parent, familyId, 'baby', 'Living room');
    const s = await share(parent, familyId, one);
    expect(s.r.status).toBe(200);
    const ids = async (c: Client) => (await c.req<MeResponse>('GET', '/api/me')).data.devices.map((d) => d.id);
    expect(await ids(one)).toContain(s.guestId);
    expect(await ids(two)).not.toContain(s.guestId);
  });
});

describe('baby records', () => {
  it('logs, edits and deletes records, encrypted at rest', async () => {
    const { parent, familyId } = await newParent();
    const babies = (await parent.req('GET', '/api/babies')).data.babies;
    expect(babies[0]).toMatchObject({ name: 'Ava', birthDate: '2026-08-01', sex: 'girl', province: 'ON' });
    const babyId = babies[0].id;
    const at = Date.now() - 3600_000;
    const r = await parent.req('POST', '/api/entries', { babyId, at, end: null, data: { type: 'feed', kind: 'bottle', ml: 120, milk: 'formula', note: 'secret note' } });
    expect(r.status).toBe(200);
    expect(r.data.entry.by).toBe('Parent phone');
    const raw = srv.store.db.prepare('SELECT data FROM entries WHERE id = ?').get(r.data.entry.id) as { data: string };
    expect(raw.data).not.toContain('secret note');
    expect(raw.data).not.toContain('120');
    const rawBaby = srv.store.db.prepare('SELECT data FROM babies WHERE id = ?').get(babyId) as { data: string };
    expect(rawBaby.data).not.toContain('Ava');

    const upd = await parent.req('POST', '/api/entries/update', { id: r.data.entry.id, at, end: null, data: { type: 'feed', kind: 'bottle', ml: 150, milk: 'formula' } });
    expect(upd.data.entry.data.ml).toBe(150);
    // Changing a record into another kind is refused.
    expect((await parent.req('POST', '/api/entries/update', { id: r.data.entry.id, at, end: null, data: { type: 'diaper', wet: true, dirty: false } })).status).toBe(400);
    const list = await parent.req('GET', `/api/entries?baby=${babyId}&from=${at - 1000}&to=${Date.now() + 1000}`);
    expect(list.data.entries).toHaveLength(1);
    expect((await parent.req('POST', '/api/entries/delete', { id: r.data.entry.id })).status).toBe(200);
    expect((await parent.req('POST', '/api/entries/delete', { id: r.data.entry.id })).status).toBe(404);
  });

  it('runs one sleep timer at a time and validates records', async () => {
    const { parent } = await newParent();
    const babyId = (await parent.req('GET', '/api/babies')).data.babies[0].id;
    const start = await parent.req('POST', '/api/entries', { babyId, at: Date.now() - 60_000, end: null, data: { type: 'sleep' } });
    expect(start.status).toBe(200);
    expect((await parent.req('POST', '/api/entries', { babyId, at: Date.now(), end: null, data: { type: 'sleep' } })).status).toBe(409);
    expect((await parent.req('POST', '/api/entries/update', { id: start.data.entry.id, at: start.data.entry.at, end: Date.now(), data: { type: 'sleep' } })).status).toBe(200);
    // One breastfeeding timer at a time, but bottles and diapers are moments, never timers.
    const at = Date.now() - 30_000;
    expect((await parent.req('POST', '/api/entries', { babyId, at, end: null, data: { type: 'feed', kind: 'breast', side: 'left' } })).status).toBe(200);
    expect((await parent.req('POST', '/api/entries', { babyId, at, end: null, data: { type: 'feed', kind: 'breast', side: 'right' } })).status).toBe(409);
    for (let i = 0; i < 2; i++) {
      const bottle = await parent.req('POST', '/api/entries', { babyId, at, end: null, data: { type: 'feed', kind: 'bottle', ml: 90, milk: 'formula' } });
      expect(bottle.status).toBe(200);
      expect(bottle.data.entry.end).toBe(at);
    }
    // Bad records.
    expect((await parent.req('POST', '/api/entries', { babyId, at: Date.now(), end: null, data: { type: 'diaper', wet: false, dirty: false } })).status).toBe(400);
    expect((await parent.req('POST', '/api/entries', { babyId, at: Date.now(), end: null, data: { type: 'temp', celsius: 50 } })).status).toBe(400);
    expect((await parent.req('POST', '/api/entries', { babyId, at: Date.now() + 3600_000, end: null, data: { type: 'note', text: 'future' } })).status).toBe(400);
    expect((await parent.req('POST', '/api/entries', { babyId, at: Date.now(), end: Date.now() - 1000, data: { type: 'sleep' } })).status).toBe(400);
    expect((await parent.req('POST', '/api/entries', { babyId, at: Date.now(), end: null, data: { type: 'note', text: 'x', extra: 1 } })).status).toBe(400);
  });

  it('keeps every family\'s records private, including from baby screens', async () => {
    const a = await newParent();
    const b = await newParent();
    const aBaby = (await a.parent.req('GET', '/api/babies')).data.babies[0].id;
    expect((await b.parent.req('GET', `/api/entries?baby=${aBaby}`)).status).toBe(404);
    expect((await b.parent.req('POST', '/api/entries', { babyId: aBaby, at: Date.now(), end: null, data: { type: 'note', text: 'hi' } })).status).toBe(404);
    const e = await a.parent.req('POST', '/api/entries', { babyId: aBaby, at: Date.now(), end: null, data: { type: 'note', text: 'mine' } });
    expect((await b.parent.req('POST', '/api/entries/delete', { id: e.data.entry.id })).status).toBe(404);
    const { dev: tablet } = await pair(a.parent, a.familyId, 'baby');
    expect((await tablet.req('GET', '/api/babies')).status).toBe(403);
    expect((await tablet.req('GET', '/api/export')).status).toBe(403);
  });

  it('tells the family when records change, and exports everything', async () => {
    const { parent, email } = await newParent();
    const other = await secondPhone(email);
    const o = await other.ws();
    const babyId = (await parent.req('GET', '/api/babies')).data.babies[0].id;
    const told = o.next('care-changed');
    await parent.req('POST', '/api/entries', { babyId, at: Date.now(), end: null, data: { type: 'diaper', wet: true, dirty: true } });
    expect(await told).toEqual({ t: 'care-changed', babyId });
    const ex = await parent.req('GET', '/api/export');
    expect(ex.headers.get('content-disposition')).toContain('attachment');
    expect(ex.data.babies[0].entries[0].data).toMatchObject({ type: 'diaper' });
    o.ws.close();
  });

  it('refuses smart insights until a parent turns them on, and when no provider is set up', async () => {
    const { parent } = await newParent();
    const babyId = (await parent.req('GET', '/api/babies')).data.babies[0].id;
    expect((await parent.req('POST', '/api/insights', { babyId, lang: 'en' })).status).toBe(403);
    await parent.req('POST', '/api/settings', { sessionDays: 30, guestMinutes: 60, ai: true });
    expect((await parent.req('POST', '/api/insights', { babyId, lang: 'en' })).status).toBe(503);
    expect((await parent.req('POST', '/api/ask', { babyId, lang: 'en', question: 'Is this normal?' })).status).toBe(503);
  });
});

describe('growth and schedules', () => {
  it('matches the WHO tables', () => {
    expect(percentile('weight', 'boy', 0, 3.3464)).toBe(50);
    expect(percentile('length', 'girl', 12, 74.0)).toBeCloseTo(50, 0);
    // The WHO 97.7th percentile for boys' weight at 6 months is about 9.8 kg (z = 2).
    expect(valueAtZ('weight', 'boy', 6, 2)).toBeCloseTo(9.8, 1);
    expect(percentile('weight', 'boy', 30, 12)).toBeNull();
  });

  it('works out ages and daily totals', () => {
    const now = new Date(2026, 11, 11, 12).getTime();
    expect(ageOf('2026-08-01', now)).toMatchObject({ months: 4, monthDays: 10 });
    const e = (at: number, data: Entry['data'], end: number | null = null): Entry => ({ id: randomId(), babyId: 'b', at, end, data, by: null, updatedAt: at });
    const day = summarize([
      e(now - 3600_000, { type: 'feed', kind: 'bottle', ml: 90, milk: 'formula' }),
      e(now - 7200_000, { type: 'sleep' }, now - 3600_000),
      e(now - 600_000, { type: 'diaper', wet: true, dirty: true }),
    ], 1, now)[0]!;
    expect(day).toMatchObject({ feeds: 1, bottleMl: 90, sleepMin: 60, wet: 1, dirty: 1 });
  });

  it('has a schedule for every province and unique milestone keys', () => {
    expect(Object.keys(VACCINE_SCHEDULE)).toHaveLength(13);
    for (const visits of Object.values(VACCINE_SCHEDULE)) expect(visits.some((v) => v.months === 2)).toBe(true);
    const keys = MILESTONES.flatMap((m) => m.items.map((i) => i.key));
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^m\d{1,2}-[a-z0-9]{2,12}$/);
  });
});

describe('storage security', () => {
  it('detects tampering and refuses values moved between records', () => {
    const v = new Vault(TEST_KEY);
    const sealed = v.seal('entry:a', { ml: 90 });
    expect(v.open('entry:a', sealed)).toEqual({ ml: 90 });
    expect(() => v.open('entry:b', sealed)).toThrow();
    const parts = sealed.split('.');
    parts[2] = parts[2]!.slice(0, -2) + (parts[2]!.endsWith('A') ? 'BB' : 'AA');
    expect(() => v.open('entry:a', parts.join('.'))).toThrow();
    // A shortened authentication tag is refused, so it can't be guessed.
    const short = sealed.split('.');
    short[3] = Buffer.from(short[3]!, 'base64url').subarray(0, 4).toString('base64url');
    expect(() => v.open('entry:a', short.join('.'))).toThrow();
    expect(() => new Vault('short')).toThrow();
  });

  it('requires a data key in production', () => {
    const before = process.env.DATA_KEY;
    delete process.env.DATA_KEY;
    expect(() => loadConfig({ production: true })).toThrow(/DATA_KEY/);
    if (before) process.env.DATA_KEY = before;
  });

  it('upgrades a database from the first version without losing families', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkb-'));
    const file = path.join(dir, 'old.db');
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE families (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
      CREATE TABLE devices (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK (role IN ('parent', 'baby')), name TEXT NOT NULL, pub TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0, token_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, last_seen INTEGER);
      CREATE TABLE endorsements (device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE, signer_id TEXT NOT NULL, sig TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (device_id, signer_id));
      INSERT INTO families VALUES ('fam1', 1);
      INSERT INTO devices VALUES ('dev1', 'fam1', 'baby', 'Nursery', 'pub', 1, 'hash1', 1, NULL);
      INSERT INTO endorsements VALUES ('dev1', 'dev0', 'sig', 1);`);
    old.close();
    const s = new Store(file, new Vault(TEST_KEY));
    expect(s.familyDevices('fam1')[0]).toMatchObject({ id: 'dev1', name: 'Nursery', expiresAt: null, endorsements: [{ signer: 'dev0', sig: 'sig' }] });
    expect(s.deviceByToken('hash1')?.id).toBe('dev1');
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('sets the sign-in ticket cookie HttpOnly with a short life', async () => {
    const c = await new Client().init();
    await c.req('POST', '/api/auth/signup', { email: `ck-${randomId(4)}@example.com`.toLowerCase(), name: 'Cy', password: PASSWORD });
    const t = c.lastSetCookie.find((x) => x.startsWith('pkb_t='))!;
    expect(t).toContain('HttpOnly');
    expect(t).toContain('Max-Age=600');
    expect((await c.req('POST', '/api/auth/complete', { pub: c.key.pub, name: 'Phone', baby: BABY })).status).toBe(200);
    const dev = c.lastSetCookie.find((x) => x.startsWith('pkb='))!;
    expect(dev).toContain('SameSite=Strict');
    expect(Number(/Max-Age=(\d+)/.exec(dev)![1])).toBeLessThanOrEqual(30 * 86400);
  });

  it('rejects Google tokens that are not exactly right', async () => {
    const cfg = { ...loadConfig({ dataKey: TEST_KEY }), google: { clientId: 'client-1', clientSecret: 's' }, publicUrl: 'https://p.example' };
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' }) as { n: string; e: string };
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ keys: [{ kid: 'k1', kty: 'RSA', n: jwk.n, e: jwk.e }] }))) as typeof fetch;
    const now = Math.floor(Date.now() / 1000);
    const token = (claims: Record<string, unknown>, kid = 'k1') => {
      const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid })).toString('base64url');
      const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
      return `${h}.${p}.${crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), privateKey).toString('base64url')}`;
    };
    const good = { iss: 'https://accounts.google.com', aud: 'client-1', exp: now + 600, iat: now, nonce: 'n1', email: 'A@Example.com', email_verified: true, sub: '123', given_name: 'Ann' };
    try {
      expect(await verifyGoogleIdToken(cfg, token(good), 'n1')).toEqual({ sub: '123', email: 'a@example.com', name: 'Ann' });
      await expect(verifyGoogleIdToken(cfg, token(good), 'other')).rejects.toThrow();
      await expect(verifyGoogleIdToken(cfg, token({ ...good, aud: 'someone-else' }), 'n1')).rejects.toThrow();
      await expect(verifyGoogleIdToken(cfg, token({ ...good, iss: 'https://evil.example' }), 'n1')).rejects.toThrow();
      await expect(verifyGoogleIdToken(cfg, token({ ...good, exp: now - 3600 }), 'n1')).rejects.toThrow();
      await expect(verifyGoogleIdToken(cfg, token({ ...good, email_verified: false }), 'n1')).rejects.toThrow();
      const t = token(good).split('.');
      t[1] = Buffer.from(JSON.stringify({ ...good, sub: '999' })).toString('base64url');
      await expect(verifyGoogleIdToken(cfg, t.join('.'), 'n1')).rejects.toThrow();
    } finally {
      globalThis.fetch = real;
    }
  });

  it('has no Google routes when Google is not set up', async () => {
    const r = await fetch(base + '/auth/google/start', { redirect: 'manual' });
    expect(r.status).toBe(404);
  });
});

describe('guest link fragment', () => {
  const d = 'A'.repeat(41) + '-_';
  it('never ends in a character chat apps drop from links', () => {
    expect(guestFragment(d)).toMatch(/[A-Za-z0-9]$/);
    expect(guestSecretFrom(guestFragment(d))).toBe(d);
  });
  it('still opens links made before the ending, and survives what chat apps add', () => {
    expect(guestSecretFrom(d)).toBe(d);
    expect(guestSecretFrom(encodeURIComponent(guestFragment(d)) + ')')).toBe(d);
  });
  it('refuses a link that lost characters', () => {
    expect(guestSecretFrom(d.slice(0, 42))).toBeNull();
    expect(guestSecretFrom('')).toBeNull();
  });
});

describe('two parents with their own families', () => {
  /** Parent A makes an invite link; the device `who` (in another family) opens it and asks to move. */
  async function moveVia(inviter: Client, familyId: string, who: Client) {
    const code = newInviteCode();
    const { lookupId, macKey } = await inviteKeys(code);
    const roster = [{ id: inviter.key.id, pub: inviter.key.pub, role: 'parent' as const }];
    const rosterMac = await mac(macKey, statements.roster(familyId, 'parent', roster));
    expect((await inviter.req('POST', '/api/invites', { lookupId, role: 'parent', roster, rosterMac, ttl: 'long' })).status).toBe(200);
    const next = await generateDeviceKey();
    const joinMac = await mac(macKey, statements.join(lookupId, next.id, next.pub, 'parent'));
    const r = await who.req('POST', '/api/invites/move', { lookupId, pub: next.pub, name: 'B phone', joinMac });
    return { r, next, lookupId };
  }

  it('moves a parent account into the other family once that family approves, and brings the records along', async () => {
    const a = await newParent('A phone');
    const b = await newParent('B phone');
    // B has the same baby (same name) and one more; one record each.
    const bBabies = (await b.parent.req('GET', '/api/babies')).data.babies as { id: string; name: string }[];
    const at = Date.now() - 60_000;
    expect((await b.parent.req('POST', '/api/entries', { babyId: bBabies[0]!.id, at, end: at, data: { type: 'diaper', wet: true, dirty: false } })).status).toBe(200);
    const leo = (await b.parent.req('POST', '/api/babies', { profile: { ...BABY, name: 'Leo' } })).data.id as string;
    expect((await b.parent.req('POST', '/api/entries', { babyId: leo, at, end: at, data: { type: 'diaper', wet: false, dirty: true } })).status).toBe(200);

    const preview = await b.parent.req('GET', '/api/family/leave-preview');
    expect(preview.data).toEqual({ alone: true, babies: ['Ava', 'Leo'], screens: [] });

    const oldJar = new Map(b.parent.jar);
    const { r, next } = await moveVia(a.parent, a.familyId, b.parent);
    expect(r.status).toBe(200);
    // Nothing moves before A says yes.
    let me = (await b.parent.req<MeResponse>('GET', '/api/me')).data;
    expect(me.device).toMatchObject({ id: next.id, familyId: a.familyId, approved: false });
    expect(srv.store.account(srv.store.device(next.id)!.account_id!)!.family_id).toBe(b.familyId);
    expect(srv.store.babies(a.familyId).length).toBe(1);

    const claim = (await a.parent.req('GET', '/api/invites/pending')).data.claims.find((c: { device: { id: string } }) => c.device.id === next.id);
    const sig = await sign(a.parent.key.privateKey, statements.endorse(a.familyId, next.id, next.pub, 'parent'));
    expect((await a.parent.req('POST', '/api/endorse', { deviceId: claim.device.id, sig })).status).toBe(200);

    me = (await b.parent.req<MeResponse>('GET', '/api/me')).data;
    expect(me.device).toMatchObject({ familyId: a.familyId, approved: true });
    expect(me.account?.email).toBe(b.email);
    const family = (await a.parent.req('GET', '/api/account')).data.family as { email: string }[];
    expect(family.map((x) => x.email).sort()).toEqual([a.email, b.email].sort());
    // Same-name babies are put together; the other one comes over as it is.
    const babies = srv.store.babies(a.familyId);
    expect(babies.map((x) => x.name).sort()).toEqual(['Ava', 'Leo']);
    const ava = babies.find((x) => x.name === 'Ava')!;
    expect(srv.store.entriesOfType(a.familyId, ava.id, ['diaper']).length).toBe(1);
    expect(srv.store.entriesOfType(a.familyId, leo, ['diaper']).length).toBe(1);
    // The old family had nothing left, so it is gone, and the old device no longer works.
    expect(srv.store.familyDevices(b.familyId)).toEqual([]);
    const old = new Client(); old.key = b.parent.key; old.jar = oldJar;
    expect((await old.req('GET', '/api/me')).status).toBe(401);
    // Signing in again on another phone lands in the new family.
    const phone = await secondPhone(b.email);
    expect((await phone.req<MeResponse>('GET', '/api/me')).data.device.familyId).toBe(a.familyId);
  });

  it('leaves the records with a parent who stays behind, and keeps a baby screen there', async () => {
    const a = await newParent('A phone');
    const b = await newParent('B phone');
    const { dev: screen } = await pair(b.parent, b.familyId, 'baby', 'Nursery');
    const { dev: grandma } = await pair(b.parent, b.familyId, 'parent', 'Grandma');
    expect((await b.parent.req('GET', '/api/family/leave-preview')).data).toEqual({ alone: false, babies: [], screens: ['Nursery'] });
    const { r, next } = await moveVia(a.parent, a.familyId, b.parent);
    expect(r.status).toBe(200);
    const sig = await sign(a.parent.key.privateKey, statements.endorse(a.familyId, next.id, next.pub, 'parent'));
    expect((await a.parent.req('POST', '/api/endorse', { deviceId: next.id, sig })).status).toBe(200);
    expect(srv.store.babies(b.familyId).length).toBe(1);
    expect(srv.store.babies(a.familyId).length).toBe(1);
    expect((await grandma.req<MeResponse>('GET', '/api/me')).data.devices.map((d) => d.name).sort()).toEqual(['Grandma', 'Nursery']);
    expect((await screen.req('GET', '/api/me')).status).toBe(200);
  });

  it('refuses a move into the same family, or with a code for a baby screen', async () => {
    const a = await newParent('A phone');
    expect((await moveVia(a.parent, a.familyId, a.parent)).r.status).toBe(409);
    const b = await newParent('B phone');
    const code = newInviteCode();
    const { lookupId, macKey } = await inviteKeys(code);
    const roster = [{ id: a.parent.key.id, pub: a.parent.key.pub, role: 'parent' as const }];
    const rosterMac = await mac(macKey, statements.roster(a.familyId, 'baby', roster));
    expect((await a.parent.req('POST', '/api/invites', { lookupId, role: 'baby', roster, rosterMac })).status).toBe(200);
    const next = await generateDeviceKey();
    const joinMac = await mac(macKey, statements.join(lookupId, next.id, next.pub, 'parent'));
    expect((await b.parent.req('POST', '/api/invites/move', { lookupId, pub: next.pub, name: 'B', joinMac })).status).toBe(404);
  });
});
