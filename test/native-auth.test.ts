// The phone app signs in with bearer tokens instead of cookies. The browser's cookie rules must not weaken.
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { generateDeviceKey, inviteKeys, mac, newInviteCode, randomId, statements, type DeviceKey } from '../src/shared/crypto.js';
import { BABY, Client, PASSWORD, base, newParent, useServer } from './helpers.js';

useServer();

/** What the app does: a custom header, tokens it keeps itself, no cookies and no Origin. */
class App {
  key!: DeviceKey;
  ticket?: string;
  token?: string;
  async init() { this.key = await generateDeviceKey(); return this; }
  async req<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const r = await fetch(base + path, {
      method,
      headers: {
        'x-peekaboo-app': '1',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        ...(this.ticket ? { 'x-peekaboo-ticket': this.ticket } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = (await r.json().catch(() => ({}))) as T & { ticket?: string; token?: string };
    if (data.ticket) this.ticket = data.ticket;
    if (data.token) this.token = data.token;
    return { status: r.status, data, setCookie: r.headers.getSetCookie() };
  }
  async signUpAndStart() {
    const email = `a-${randomId(6)}@example.com`.toLowerCase();
    await this.init();
    const up = await this.req('POST', '/api/auth/signup', { email, name: 'Sam', password: PASSWORD });
    const done = await this.req('POST', '/api/auth/complete', { pub: this.key.pub, name: 'Sam phone', baby: BABY });
    return { email, up, done };
  }
  ws(headers: Record<string, string> = {}): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { 'x-peekaboo-app': '1', authorization: `Bearer ${this.token}`, ...headers } });
      ws.on('open', () => resolve(ws));
      ws.on('unexpected-response', (_req, res) => reject(new Error(String(res.statusCode))));
      ws.on('error', reject);
    });
  }
}

describe('app sign-in', () => {
  it('hands out the ticket and the device token in the body, and sets no cookies', async () => {
    const a = new App();
    const { up, done } = await a.signUpAndStart();
    expect(up.status).toBe(200);
    expect(up.data.ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(up.setCookie).toEqual([]);
    expect(done.status).toBe(200);
    expect(done.data.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(done.setCookie).toEqual([]);
    expect((await a.req('GET', '/api/me')).status).toBe(200);
  });

  it('signs in again with a password, and the ticket works only once', async () => {
    const a = new App();
    const { email } = await a.signUpAndStart();
    const again = new App();
    again.key = await generateDeviceKey();
    expect((await again.req('POST', '/api/auth/login', { email, password: 'wrong wrong wrong' })).status).toBe(401);
    const login = await again.req('POST', '/api/auth/login', { email, password: PASSWORD });
    expect(login.data.twoStep).toBe(false);
    const ticket = again.ticket!;
    const done = await again.req('POST', '/api/auth/complete', { pub: again.key.pub, name: 'Second phone' });
    expect(done.status).toBe(200);
    expect(done.data.newDevice).toBe(true);
    const replay = new App();
    replay.key = await generateDeviceKey();
    replay.ticket = ticket;
    expect((await replay.req('POST', '/api/auth/complete', { pub: replay.key.pub, name: 'Replay' })).status).toBe(401);
  });

  it('sends no Origin header, which a browser POST must have', async () => {
    const a = new App();
    const { done } = await a.signUpAndStart();
    expect(done.status).toBe(200);
    const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(r.status).toBe(403);
  });

  it('ends the token on sign-out', async () => {
    const a = new App();
    await a.signUpAndStart();
    expect((await a.req('POST', '/api/auth/logout', {})).status).toBe(200);
    expect((await a.req('GET', '/api/me')).status).toBe(401);
  });

  it('rejects a made-up or malformed token', async () => {
    const a = await new App().init();
    a.token = 'x'.repeat(43);
    expect((await a.req('GET', '/api/me')).status).toBe(401);
    expect((await a.req('GET', '/api/me', undefined, { authorization: 'Bearer short' })).status).toBe(401);
  });

  it('lets an invited parent join with a token too', async () => {
    const { parent, familyId } = await newParent();
    // The same invite flow the browser uses, with the app as the joining device.
    const code = newInviteCode();
    const { lookupId, macKey } = await inviteKeys(code);
    const roster = [{ id: parent.key.id, pub: parent.key.pub, role: 'parent' as const }];
    const rosterMac = await mac(macKey, statements.roster(familyId, 'parent', roster));
    expect((await parent.req('POST', '/api/invites', { lookupId, role: 'parent', roster, rosterMac })).status).toBe(200);
    const a = await new App().init();
    const joinMac = await mac(macKey, statements.join(lookupId, a.key.id, a.key.pub, 'parent'));
    const claim = await a.req('POST', '/api/invites/claim', { lookupId, pub: a.key.pub, name: 'Partner phone', joinMac });
    expect(claim.status).toBe(200);
    expect(claim.data.token).toBeTruthy();
    expect(claim.setCookie).toEqual([]);
  });
});

describe('app mode does not weaken the browser rules', () => {
  it('ignores cookies when the app header is present', async () => {
    const { parent } = await newParent();
    const r = await parent.req('GET', '/api/me', undefined, { 'x-peekaboo-app': '1' });
    expect(r.status).toBe(401);
  });

  it('ignores a bearer token when the app header is missing', async () => {
    const a = new App();
    await a.signUpAndStart();
    const r = await fetch(base + '/api/me', { headers: { authorization: `Bearer ${a.token}` } });
    expect(r.status).toBe(401);
  });

  it('still blocks cross-site POSTs from a browser', async () => {
    const c = await new Client().init();
    expect((await c.req('POST', '/api/family', { pub: c.key.pub, name: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
  });

  it('never answers a cross-site preflight, so a web page cannot send the app header', async () => {
    const r = await fetch(base + '/api/auth/login', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-peekaboo-app' },
    });
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
    expect(r.headers.get('access-control-allow-headers')).toBeNull();
  });

  it('keeps the browser sign-in on cookies', async () => {
    const { parent } = await newParent();
    expect(parent.jar.size).toBeGreaterThan(0);
    const r = await parent.req('GET', '/api/me');
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.data)).not.toContain('"token"');
  });
});

describe('app real-time connection', () => {
  it('connects with a token and no Origin', async () => {
    const a = new App();
    await a.signUpAndStart();
    const ws = await a.ws();
    ws.close();
  });

  it('rejects a bad token, and cookies alone', async () => {
    const a = new App();
    await a.signUpAndStart();
    a.token = 'y'.repeat(43);
    await expect(a.ws()).rejects.toThrow('401');
    const { parent } = await newParent();
    const cookieOnly = new Promise((resolve, reject) => {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { 'x-peekaboo-app': '1', cookie: parent.cookie } });
      ws.on('open', () => resolve('open'));
      ws.on('unexpected-response', (_q, res) => reject(new Error(String(res.statusCode))));
      ws.on('error', reject);
    });
    await expect(cookieOnly).rejects.toThrow('401');
  });

  it('still rejects an origin-less socket without the app header', async () => {
    const a = new App();
    await a.signUpAndStart();
    const ws = new Promise((resolve, reject) => {
      const s = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { authorization: `Bearer ${a.token}` } });
      s.on('open', () => resolve('open'));
      s.on('unexpected-response', (_q, res) => reject(new Error(String(res.statusCode))));
      s.on('error', reject);
    });
    await expect(ws).rejects.toThrow('403');
  });
});
