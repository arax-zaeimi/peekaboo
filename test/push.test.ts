import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fcmAccount } from '../src/server/config.js';
import { Fcm, LOST_MS, Push } from '../src/server/push.js';
import { newParent, pair, srv, useServer, type Client } from './helpers.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });

// A stand-in for Google: checks the signed sign-in, hands out an access token and records what is sent.
interface Sent { token: string; notification: { title: string; body: string }; android: { priority: string; notification: { channel_id: string } } }
const google = { sent: [] as Sent[], signIns: 0, answer: [] as number[], paths: [] as string[] };
const account = { projectId: 'peekaboo-test', clientEmail: 'push@example.com', privateKey, authUrl: '', sendUrl: '' };
const fake = http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = Buffer.concat(chunks).toString();
  const reply = (status: number, data: object) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (req.url === '/token') {
    const [head, claims, sig] = new URLSearchParams(body).get('assertion')!.split('.');
    const good = crypto.verify('sha256', Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(sig!, 'base64url'));
    const c = JSON.parse(Buffer.from(claims!, 'base64url').toString());
    if (!good || c.iss !== account.clientEmail || c.aud !== account.authUrl) return reply(400, {});
    google.signIns++;
    return reply(200, { access_token: 'access-1', expires_in: 3600 });
  }
  if (req.headers.authorization !== 'Bearer access-1') return reply(401, {});
  google.paths.push(req.url!);
  const status = google.answer.shift() ?? 200;
  if (status === 200) google.sent.push(JSON.parse(body).message);
  reply(status, {});
});

useServer({ fcm: account });
beforeAll(async () => {
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  account.authUrl = `${at}/token`;
  account.sendUrl = at;
});
afterAll(() => { fake.closeAllConnections(); fake.close(); });
beforeEach(() => { google.sent = []; google.answer = []; google.paths = []; });

const phoneToken = (n: string) => `phone-token-${n}`.padEnd(40, '0');
const register = (c: Client, token: string, lang = 'en') => c.req('POST', '/api/push/register', { token, lang });
const alert = (c: Client) => c.req<{ sent: number }>('POST', '/api/push/alert', {});

async function family(n: string) {
  const { parent, familyId } = await newParent();
  const { dev: baby } = await pair(parent, familyId, 'baby', 'Nursery tablet');
  expect((await register(parent, phoneToken(n))).status).toBe(200);
  return { parent, baby, familyId };
}

describe('alerts to phones', () => {
  it('go to every parent phone of that family only, in their language, and say nothing private', async () => {
    const { parent, baby, familyId } = await family('a1');
    const { dev: second } = await pair(parent, familyId, 'parent', 'Second phone');
    await register(second, phoneToken('a2'), 'fa');
    await family('other');

    expect((await alert(baby)).data).toEqual({ sent: 2 });
    expect(google.sent.map((m) => m.token).sort()).toEqual([phoneToken('a1'), phoneToken('a2')]);
    expect(google.paths[0]).toBe('/v1/projects/peekaboo-test/messages:send');
    const en = google.sent.find((m) => m.token === phoneToken('a1'))!;
    expect(en.android).toMatchObject({ priority: 'HIGH', notification: { channel_id: 'alerts' } });
    expect(google.sent.find((m) => m.token === phoneToken('a2'))!.notification.title).toBe('پیکابو');
    const all = JSON.stringify(google.sent);
    for (const secret of ['Nursery', 'Ava', 'Sam', familyId, baby.key.id, parent.key.id]) expect(all).not.toContain(secret);
  });

  it('keeps the phone token sealed in the database', async () => {
    const { parent } = await family('sealed');
    const row = srv.store.db.prepare('SELECT token FROM push_tokens WHERE device_id = ?').get(parent.key.id) as { token: string };
    expect(row.token).not.toContain('phone-token');
  });

  it('only a baby screen raises them, and only a parent receives them', async () => {
    const { parent, baby } = await family('roles');
    expect((await alert(parent)).status).toBe(403);
    expect((await parent.req('POST', '/api/push/listening', { on: true })).status).toBe(403);
    expect((await register(baby, phoneToken('baby'))).status).toBe(403);
    expect((await parent.req('POST', '/api/push/register', { token: 'bad token', lang: 'en' })).status).toBe(400);
  });

  it('stop for a phone that signed out, that changed hands, or that removed the app', async () => {
    const a = await family('gone');
    await a.parent.req('POST', '/api/auth/logout', {});
    expect((await alert(a.baby)).data.sent).toBe(0);

    const b = await family('hands');
    const c = await family('hands'); // the same phone, now signed in to another family
    expect((await alert(b.baby)).data.sent).toBe(0);
    expect((await alert(c.baby)).data.sent).toBe(1);

    google.answer = [404];
    expect((await alert(c.baby)).data.sent).toBe(0);
    expect(srv.store.pushTargets(c.familyId)).toEqual([]);
  });

  it('try once more when Google has a problem, and keep the phone', async () => {
    const f = await family('retry');
    google.answer = [503];
    expect((await alert(f.baby)).data.sent).toBe(1);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    google.answer = [503, 503];
    expect((await alert(f.baby)).data.sent).toBe(0);
    quiet.mockRestore();
    expect(srv.store.pushTargets(f.familyId)).toHaveLength(1);
  });

  it('are limited per baby screen', async () => {
    const f = await family('limit');
    for (let i = 0; i < 5; i++) expect((await alert(f.baby)).status).toBe(200);
    expect((await alert(f.baby)).status).toBe(429);
  });

  it('sign in to Google once for many alerts', async () => {
    google.signIns = 0;
    const fcm = new Fcm(account);
    await fcm.send(phoneToken('x'), 'en');
    await fcm.send(phoneToken('x'), 'en');
    expect(google.signIns).toBe(1);
  });

  it('are offered only when set up', async () => {
    const { parent } = await newParent();
    expect((await parent.req('GET', '/api/features')).data.push).toBe(true);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(fcmAccount('')).toBeNull();
    expect(fcmAccount('not a key')).toBeNull();
    quiet.mockRestore();
    const key = { project_id: 'p', client_email: 'e@example.com', private_key: privateKey };
    expect(fcmAccount(Buffer.from(JSON.stringify(key)).toString('base64'))).toMatchObject({ projectId: 'p', clientEmail: 'e@example.com' });
  });
});

describe('a listening baby screen that disappears', () => {
  const sweeper = () => new Push(srv.store, srv.hub, { fcm: account } as never);

  it('is reported once, and again only after it came back', async () => {
    const f = await family('lost');
    await f.baby.req('POST', '/api/push/listening', { on: true });
    const { ws } = await f.baby.ws();
    const push = sweeper();
    const t = Date.now();
    await push.sweep(t);
    await push.sweep(t + LOST_MS * 2);
    expect(google.sent).toHaveLength(0); // connected: nothing to say

    ws.close();
    await vi.waitFor(() => expect(srv.hub.isOnline(f.baby.key.id)).toBe(false));
    await push.sweep(t);
    await push.sweep(t + LOST_MS - 1);
    expect(google.sent).toHaveLength(0); // a short drop is normal
    await push.sweep(t + LOST_MS);
    await push.sweep(t + LOST_MS * 3);
    expect(google.sent).toHaveLength(1);
    await sweeper().sweep(t + LOST_MS * 9); // a restarted server does not repeat it
    expect(google.sent).toHaveLength(1);

    const back = await f.baby.ws();
    await push.sweep(t);
    back.ws.close();
    await vi.waitFor(() => expect(srv.hub.isOnline(f.baby.key.id)).toBe(false));
    await push.sweep(t);
    await push.sweep(t + LOST_MS);
    expect(google.sent).toHaveLength(2);
  });

  it('is not reported when it was turned off', async () => {
    const f = await family('off');
    await f.baby.req('POST', '/api/push/listening', { on: true });
    await f.baby.req('POST', '/api/push/listening', { on: false });
    const push = sweeper();
    await push.sweep(0);
    await push.sweep(LOST_MS * 2);
    expect(google.sent).toHaveLength(0);
  });
});
