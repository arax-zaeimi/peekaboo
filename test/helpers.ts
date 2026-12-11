// Test harness: a real server on a random port with an in-memory database, and a small
// browser-like client with a cookie jar.
import { afterAll, beforeAll, expect } from 'vitest';
import WebSocket from 'ws';
import type { AddressInfo } from 'node:net';
import { generateDeviceKey, inviteKeys, mac, macVerify, newInviteCode, randomId, sign, statements, type DeviceKey } from '../src/shared/crypto.js';
import type { OpenInviteResponse, PendingClaim, ServerMessage } from '../src/shared/protocol.js';
import { startServer, type Running } from '../src/server/index.js';
import type { Config } from '../src/server/config.js';

export let srv: Running;
export let base: string;

export const TEST_KEY = 'ab'.repeat(32);

export function useServer(overrides: Partial<Config> = {}): void {
  beforeAll(async () => {
    srv = await startServer({
      port: 0, host: '127.0.0.1', dataDir: 'test-data-unused', dataKey: TEST_KEY,
      turnUrls: ['turn:turn.example.com:3478'], turnSecret: 'x'.repeat(40), stunUrls: [],
      limits: { family: 1000, invite: 1000, api: 100_000, auth: 1000 },
      ...overrides,
    }, ':memory:');
    base = `http://127.0.0.1:${(srv.http.address() as AddressInfo).port}`;
  });
  afterAll(async () => { await srv.close(); });
}

export class Client {
  jar = new Map<string, string>();
  key!: DeviceKey;
  lastSetCookie: string[] = [];
  async init() { this.key = await generateDeviceKey(); return this; }
  get cookie(): string { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  async req<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: T; headers: Headers }> {
    const r = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { origin: base, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.lastSetCookie = r.headers.getSetCookie();
    for (const c of this.lastSetCookie) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const k = pair!.slice(0, i), v = pair!.slice(i + 1);
      if (!v || /Max-Age=0\b/.test(c)) this.jar.delete(k); else this.jar.set(k, v);
    }
    return { status: r.status, data: (await r.json().catch(() => ({}))) as T, headers: r.headers };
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

export const PASSWORD = 'correct horse battery';
export const BABY = { name: 'Ava', birthDate: '2026-08-01', sex: 'girl', province: 'ON' } as const;

/** Signs up a parent account and starts a family with one baby, the way the app does. */
export async function newParent(name = 'Parent phone', email = `p-${randomId(6)}@example.com`.toLowerCase()) {
  const p = await new Client().init();
  expect((await p.req('POST', '/api/auth/signup', { email, name: 'Sam', password: PASSWORD })).status).toBe(200);
  const r = await p.req('POST', '/api/auth/complete', { pub: p.key.pub, name, baby: BABY });
  expect(r.status).toBe(200);
  return { parent: p, familyId: r.data.familyId as string, email };
}

export async function newFamily(name = 'Parent phone', role: 'parent' | 'baby' = 'parent') {
  if (role === 'parent') { const { parent, familyId } = await newParent(name); return { parent, familyId }; }
  const p = await new Client().init();
  const r = await p.req('POST', '/api/family', { pub: p.key.pub, name, role });
  expect(r.status).toBe(200);
  return { parent: p, familyId: r.data.familyId as string };
}

/** Runs the whole invite flow the way the browser does. `parent` is the inviting device. */
export async function pair(parent: Client, familyId: string, role: 'baby' | 'parent', name = 'Living room tablet', inviterRole: 'parent' | 'baby' = 'parent', code = newInviteCode()) {
  const { lookupId, macKey } = await inviteKeys(code);
  const roster = [{ id: parent.key.id, pub: parent.key.pub, role: inviterRole }];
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
