import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { AddressInfo } from 'node:net';
import {
  generateDeviceKey, inviteKeys, mac, macVerify, newInviteCode, sign, statements, verify, type DeviceKey,
} from '../src/shared/crypto.js';
import type { MeResponse, OpenInviteResponse, PendingClaim, ServerMessage } from '../src/shared/protocol.js';
import { startServer, type Running } from '../src/server/index.js';

let srv: Running;
let base: string;

beforeAll(async () => {
  srv = await startServer({
    port: 0, host: '127.0.0.1', dataDir: 'test-data-unused',
    turnUrls: ['turn:turn.example.com:3478'], turnSecret: 'x'.repeat(40), stunUrls: [],
    limits: { family: 1000, invite: 1000, api: 10000 },
  }, ':memory:');
  base = `http://127.0.0.1:${(srv.http.address() as AddressInfo).port}`;
});
afterAll(async () => { await srv.close(); });

class Client {
  cookie = '';
  key!: DeviceKey;
  async init() { this.key = await generateDeviceKey(); return this; }
  async req<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: T }> {
    const r = await fetch(base + path, {
      method,
      headers: { origin: base, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = r.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!;
    return { status: r.status, data: (await r.json().catch(() => ({}))) as T };
  }
  ws(origin = base): Promise<{ ws: WebSocket; inbox: ServerMessage[]; next: (t: string) => Promise<ServerMessage> }> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { origin, cookie: this.cookie } });
      const inbox: ServerMessage[] = [];
      const waiters: [string, (m: ServerMessage) => void][] = [];
      ws.on('message', (d) => {
        const m = JSON.parse(d.toString()) as ServerMessage;
        inbox.push(m);
        const i = waiters.findIndex(([t]) => t === m.t);
        if (i >= 0) waiters.splice(i, 1)[0]![1](m);
      });
      const next = (t: string) => new Promise<ServerMessage>((res) => waiters.push([t, res]));
      ws.on('open', () => resolve({ ws, inbox, next }));
      ws.on('unexpected-response', (_req, res) => reject(new Error(String(res.statusCode))));
      ws.on('error', reject);
    });
  }
}

async function newFamily(name = 'Parent phone') {
  const p = await new Client().init();
  const r = await p.req('POST', '/api/family', { pub: p.key.pub, name });
  expect(r.status).toBe(200);
  return { parent: p, familyId: r.data.familyId as string };
}

/** Runs the whole invite flow the way the browser does. */
async function pair(parent: Client, familyId: string, role: 'baby' | 'parent', name = 'Living room tablet') {
  const code = newInviteCode();
  const { lookupId, macKey } = await inviteKeys(code);
  const roster = [{ id: parent.key.id, pub: parent.key.pub, role: 'parent' as const }];
  const rosterMac = await mac(macKey, statements.roster(familyId, role, roster));
  expect((await parent.req('POST', '/api/invites', { lookupId, role, roster, rosterMac })).status).toBe(200);

  const dev = await new Client().init();
  const theirKeys = await inviteKeys(code);
  const open = await dev.req<OpenInviteResponse>('POST', '/api/invites/open', { lookupId: theirKeys.lookupId });
  expect(open.status).toBe(200);
  expect(await macVerify(theirKeys.macKey, statements.roster(open.data.familyId, open.data.role, open.data.roster), open.data.rosterMac)).toBe(true);
  const joinMac = await mac(theirKeys.macKey, statements.join(lookupId, dev.key.id, dev.key.pub, role));
  const claim = await dev.req('POST', '/api/invites/claim', { lookupId, pub: dev.key.pub, name, joinMac });
  expect(claim.status).toBe(200);

  const pending = await parent.req<{ claims: PendingClaim[] }>('GET', '/api/invites/pending');
  const c = pending.data.claims.find((x) => x.device.id === dev.key.id)!;
  expect(await macVerify(macKey, statements.join(c.lookupId, c.device.id, c.device.pub, c.device.role), c.joinMac)).toBe(true);
  const sig = await sign(parent.key.privateKey, statements.endorse(familyId, c.device.id, c.device.pub, c.device.role));
  expect((await parent.req('POST', '/api/endorse', { deviceId: c.device.id, sig })).status).toBe(200);
  return { dev, code, lookupId };
}

describe('pairing', () => {
  it('pairs a baby screen end to end, with keys the server cannot swap', async () => {
    const { parent, familyId } = await newFamily();
    const { dev } = await pair(parent, familyId, 'baby');
    const me = await dev.req<MeResponse>('GET', '/api/me');
    expect(me.data.device.role).toBe('baby');
    const babyEntry = me.data.devices.find((d) => d.id === dev.key.id)!;
    const e = babyEntry.endorsements[0]!;
    expect(e.signer).toBe(parent.key.id);
    expect(await verify(parent.key.pub, statements.endorse(familyId, dev.key.id, dev.key.pub, 'baby'), e.sig)).toBe(true);
    // A pending claim disappears once approved.
    expect((await parent.req('GET', '/api/invites/pending')).data.claims).toHaveLength(0);
  });

  it('marks a joined device approved only after a parent signs for it', async () => {
    const { parent, familyId } = await newFamily();
    const code = newInviteCode();
    const { lookupId, macKey } = await inviteKeys(code);
    const roster = [{ id: parent.key.id, pub: parent.key.pub, role: 'parent' as const }];
    await parent.req('POST', '/api/invites', { lookupId, role: 'parent', roster, rosterMac: await mac(macKey, statements.roster(familyId, 'parent', roster)) });
    const dev = await new Client().init();
    await dev.req('POST', '/api/invites/claim', { lookupId, pub: dev.key.pub, name: 'Phone 2', joinMac: await mac(macKey, statements.join(lookupId, dev.key.id, dev.key.pub, 'parent')) });
    expect((await dev.req<MeResponse>('GET', '/api/me')).data.device.approved).toBe(false);
    // An unapproved parent cannot invite others.
    expect((await dev.req('POST', '/api/invites', { lookupId: (await inviteKeys(newInviteCode())).lookupId, role: 'baby', roster, rosterMac: 'a'.repeat(43) })).status).toBe(403);
  });

  it('invite codes are single use', async () => {
    const { parent, familyId } = await newFamily();
    const { lookupId } = await pair(parent, familyId, 'baby');
    const other = await new Client().init();
    expect((await other.req('POST', '/api/invites/open', { lookupId })).status).toBe(404);
  });

  it('burns an invite after five look-ups', async () => {
    const { parent, familyId } = await newFamily();
    const { lookupId, macKey } = await inviteKeys(newInviteCode());
    const roster = [{ id: parent.key.id, pub: parent.key.pub, role: 'parent' as const }];
    await parent.req('POST', '/api/invites', { lookupId, role: 'baby', roster, rosterMac: await mac(macKey, statements.roster(familyId, 'baby', roster)) });
    const c = await new Client().init();
    for (let i = 0; i < 5; i++) expect((await c.req('POST', '/api/invites/open', { lookupId }, { 'x-test': String(i) })).status).toBe(200);
    expect((await c.req('POST', '/api/invites/open', { lookupId })).status).toBe(404);
  });

  it('rejects an endorsement with a bad signature', async () => {
    const { parent, familyId } = await newFamily();
    const { dev } = await pair(parent, familyId, 'baby');
    const forged = await sign((await generateDeviceKey()).privateKey, statements.endorse(familyId, dev.key.id, dev.key.pub, 'baby'));
    expect((await parent.req('POST', '/api/endorse', { deviceId: dev.key.id, sig: forged })).status).toBe(400);
  });
});

describe('access control', () => {
  it('blocks cross-site and origin-less POSTs', async () => {
    const c = await new Client().init();
    expect((await c.req('POST', '/api/family', { pub: c.key.pub, name: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
    const r = await fetch(base + '/api/family', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(r.status).toBe(403);
  });

  it('requires a device cookie', async () => {
    const c = await new Client().init();
    expect((await c.req('GET', '/api/me')).status).toBe(401);
  });

  it('does not let a baby screen invite devices or remove others', async () => {
    const { parent, familyId } = await newFamily();
    const { dev } = await pair(parent, familyId, 'baby');
    const { lookupId, macKey } = await inviteKeys(newInviteCode());
    const roster = [{ id: dev.key.id, pub: dev.key.pub, role: 'baby' as const }];
    const r = await dev.req('POST', '/api/invites', { lookupId, role: 'parent', roster, rosterMac: await mac(macKey, roster) });
    expect(r.status).toBe(403);
    expect((await dev.req('POST', '/api/devices/remove', { deviceId: parent.key.id })).status).toBe(403);
  });

  it('keeps families apart', async () => {
    const a = await newFamily();
    const b = await newFamily();
    expect((await a.parent.req('POST', '/api/devices/remove', { deviceId: b.parent.key.id })).status).toBe(404);
  });

  it('refuses to remove the last parent', async () => {
    const { parent } = await newFamily();
    expect((await parent.req('POST', '/api/devices/remove', { deviceId: parent.key.id })).status).toBe(409);
  });

  it('rejects malformed input', async () => {
    const c = await new Client().init();
    expect((await c.req('POST', '/api/family', { pub: c.key.pub, name: '<script>' })).status).toBe(400);
    expect((await c.req('POST', '/api/family', { pub: 'short', name: 'ok' })).status).toBe(400);
    expect((await c.req('POST', '/api/family', { pub: c.key.pub, name: 'ok', extra: 1 })).status).toBe(400);
  });

  it('hands out short-lived TURN credentials only to paired devices', async () => {
    const { parent } = await newFamily();
    const r = await parent.req('GET', '/api/ice');
    const turn = r.data.iceServers[0];
    expect(turn.urls).toEqual(['turn:turn.example.com:3478']);
    expect(turn.username).toMatch(new RegExp(`^\\d+:${parent.key.id}$`));
    expect((await new Client().req('GET', '/api/ice')).status).toBe(401);
  });

  it('sends strict security headers', async () => {
    const r = await fetch(base + '/healthz');
    expect(r.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('sets the device cookie HttpOnly and SameSite=Strict', async () => {
    const c = await new Client().init();
    const r = await fetch(base + '/api/family', {
      method: 'POST', headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ pub: c.key.pub, name: 'Phone' }),
    });
    const cookie = r.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
  });
});

describe('real-time hub', () => {
  it('rejects sockets without a cookie or from another site', async () => {
    const anon = await new Client().init();
    await expect(anon.ws()).rejects.toThrow('401');
    const { parent } = await newFamily();
    await expect(parent.ws('https://evil.example')).rejects.toThrow('403');
  });

  it('relays signals inside a family only, and tracks presence', async () => {
    const { parent, familyId } = await newFamily();
    const { dev } = await pair(parent, familyId, 'baby');
    const stranger = (await newFamily()).parent;
    const p = await parent.ws();
    const b = await dev.ws();
    const s = await stranger.ws();
    await new Promise((r) => setTimeout(r, 100));
    const presence = [...p.inbox].reverse().find((m) => m.t === 'presence') as { online: string[] };
    expect(presence.online.sort()).toEqual([parent.key.id, dev.key.id].sort());

    const got = b.next('signal');
    p.ws.send(JSON.stringify({ t: 'signal', to: dev.key.id, data: { k: 'hangup', session: 'abcdefgh' } }));
    expect(await got).toEqual({ t: 'signal', from: parent.key.id, data: { k: 'hangup', session: 'abcdefgh' } });

    s.ws.send(JSON.stringify({ t: 'signal', to: dev.key.id, data: { k: 'hangup', session: 'strangerx' } }));
    await new Promise((r) => setTimeout(r, 150));
    expect(b.inbox.some((m) => m.t === 'signal' && m.data.session === 'strangerx')).toBe(false);
    [p, b, s].forEach((x) => x.ws.close());
  });

  it('tells the inviter when its code is used', async () => {
    const { parent, familyId } = await newFamily();
    const p = await parent.ws();
    const claimed = p.next('invite-claimed');
    const { lookupId } = await pair(parent, familyId, 'parent', 'Second phone');
    expect(await claimed).toEqual({ t: 'invite-claimed', lookupId });
    p.ws.close();
  });

  it('cuts off a removed device immediately', async () => {
    const { parent, familyId } = await newFamily();
    const { dev } = await pair(parent, familyId, 'baby');
    const b = await dev.ws();
    const closed = new Promise<number>((r) => b.ws.on('close', (code) => r(code)));
    expect((await parent.req('POST', '/api/devices/remove', { deviceId: dev.key.id })).status).toBe(200);
    expect(await closed).toBe(4001);
    expect((await dev.req('GET', '/api/me')).status).toBe(401);
  });
});
