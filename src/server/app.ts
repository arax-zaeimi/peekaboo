import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { z } from 'zod';
import { fingerprint, statements, verify } from '../shared/crypto.js';
import type { IceResponse, MeResponse, OpenInviteResponse } from '../shared/protocol.js';
import type { Config } from './config.js';
import type { DeviceRow, Store } from './db.js';
import type { Hub } from './hub.js';
import * as S from './schemas.js';
import {
  RateLimiter, clearDeviceCookie, clientIp, hashToken, isSameOrigin, newToken,
  readDeviceToken, securityHeaders, setDeviceCookie, turnCredentials,
} from './security.js';
import crypto from 'node:crypto';

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  ip: string;
  body: unknown;
  device?: DeviceRow;
}

type Handler = (ctx: Ctx) => Promise<unknown> | unknown;
/** none: anyone. any: any device of a family, even one waiting for approval. member: an approved device. parent: an approved parent. */
interface Route { auth: 'none' | 'any' | 'member' | 'parent'; handler: Handler }

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

/** Paths that are views of the single-page app. */
const APP_PATHS = new Set(['/', '/pair', '/join', '/index.html']);

export function createApp(store: Store, hub: Hub, cfg: Config) {
  const limits = {
    family: new RateLimiter(cfg.limits.family, 3600_000),
    invite: new RateLimiter(cfg.limits.invite, 600_000),
    api: new RateLimiter(cfg.limits.api, 60_000),
  };

  const parse = <T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> => {
    const r = schema.safeParse(body);
    if (!r.success) throw new HttpError(400, 'That request was not valid.');
    return r.data;
  };

  const requireFamilyDevice = (ctx: Ctx, id: string): DeviceRow => {
    const d = store.device(id);
    if (!d || d.family_id !== ctx.device!.family_id) throw new HttpError(404, 'That device is not in your family.');
    return d;
  };

  const routes: Record<string, Route> = {
    'POST /api/family': {
      auth: 'none',
      async handler(ctx) {
        if (!limits.family.take(ctx.ip)) throw new HttpError(429, 'Too many attempts. Please wait a while.');
        const b = parse(S.CreateFamily, ctx.body);
        const id = await fingerprint(b.pub);
        if (store.deviceExists(id)) throw new HttpError(409, 'This device is already set up.');
        const token = newToken();
        const familyId = crypto.randomBytes(16).toString('base64url');
        store.createFamily(familyId, { id, name: b.name, pub: b.pub, role: b.role, tokenHash: hashToken(token) });
        setDeviceCookie(ctx.req, ctx.res, cfg, token);
        return { id, familyId };
      },
    },

    'GET /api/me': {
      auth: 'any',
      handler(ctx): MeResponse {
        const d = ctx.device!;
        return { device: { id: d.id, role: d.role, name: d.name, familyId: d.family_id, approved: d.approved === 1 }, devices: store.familyDevices(d.family_id) };
      },
    },

    'GET /api/ice': {
      auth: 'any',
      handler(ctx): IceResponse {
        const servers: IceResponse['iceServers'] = [];
        if (cfg.stunUrls.length) servers.push({ urls: cfg.stunUrls });
        if (cfg.turnUrls.length) servers.push({ urls: cfg.turnUrls, ...turnCredentials(cfg, ctx.device!.id) });
        return { iceServers: servers };
      },
    },

    'POST /api/invites': {
      auth: 'member',
      handler(ctx) {
        const b = parse(S.CreateInvite, ctx.body);
        const me = ctx.device!;
        // A baby screen shows a code so parents can connect; only a parent can add another baby screen.
        if (me.role === 'baby' && b.role !== 'parent') throw new HttpError(403, 'Only a parent can do that.');
        if (store.activeInvites(me.family_id) >= 8) throw new HttpError(429, 'Too many open invitations. Wait a few minutes.');
        const expiresAt = Date.now() + (b.ttl === 'long' ? cfg.linkTtlMs : cfg.inviteTtlMs);
        if (!store.createInvite({ lookupId: b.lookupId, role: b.role, roster: b.roster, rosterMac: b.rosterMac, familyId: me.family_id, inviterId: me.id, expiresAt })) {
          throw new HttpError(409, 'Please try again.');
        }
        return { expiresAt };
      },
    },

    'POST /api/invites/open': {
      auth: 'none',
      handler(ctx): OpenInviteResponse {
        if (!limits.invite.take(ctx.ip)) throw new HttpError(429, 'Too many attempts. Please wait 10 minutes.');
        const b = parse(S.OpenInvite, ctx.body);
        const inv = store.openInvite(b.lookupId);
        if (!inv) throw new HttpError(404, 'This code has expired or was already used. Ask for a new one.');
        return inv;
      },
    },

    'POST /api/invites/claim': {
      auth: 'none',
      async handler(ctx) {
        if (!limits.invite.take(ctx.ip)) throw new HttpError(429, 'Too many attempts. Please wait 10 minutes.');
        const b = parse(S.ClaimInvite, ctx.body);
        const id = await fingerprint(b.pub);
        if (store.deviceExists(id)) throw new HttpError(409, 'This device is already set up.');
        const token = newToken();
        const r = store.claimInvite(b.lookupId, { id, name: b.name, pub: b.pub, tokenHash: hashToken(token) }, b.joinMac);
        if (!r) throw new HttpError(404, 'This code has expired or was already used. Ask for a new one.');
        setDeviceCookie(ctx.req, ctx.res, cfg, token);
        hub.notifyDevice(r.inviterId, { t: 'invite-claimed', lookupId: b.lookupId });
        hub.notifyFamily(r.familyId, { t: 'devices-changed' });
        return { id, familyId: r.familyId, role: r.role };
      },
    },

    'POST /api/invites/cancel': {
      auth: 'member',
      handler(ctx) {
        const b = parse(S.CancelInvite, ctx.body);
        store.cancelInvite(b.lookupId, ctx.device!.id);
        return { ok: true };
      },
    },

    // A parent scanned the code of a baby screen that is on its own (no parents yet) in another
    // family. Tell that baby screen; it then joins the parent's family with a code derived from
    // the one it showed, which only the scanning parent can know.
    'POST /api/invites/adopt': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.AdoptOffer, ctx.body);
        const me = ctx.device!;
        const inv = store.liveInvite(b.lookupId);
        const baby = inv ? store.device(inv.inviter_id) : undefined;
        if (!inv || !baby || baby.role !== 'baby') throw new HttpError(404, 'This code has expired. Ask for a new one.');
        if (baby.family_id === me.family_id) throw new HttpError(409, 'This baby screen is already in your family.');
        if (store.familyDevices(baby.family_id).some((d) => d.role === 'parent')) {
          throw new HttpError(409, 'This baby screen belongs to another family.');
        }
        hub.notifyDevice(baby.id, { t: 'adopt-offer', lookupId: b.lookupId });
        return { ok: true };
      },
    },

    'GET /api/invites/pending': {
      auth: 'member',
      handler: (ctx) => ({ claims: store.pendingClaims(ctx.device!.id) }),
    },

    'POST /api/endorse': {
      auth: 'member',
      async handler(ctx) {
        const b = parse(S.Endorse, ctx.body);
        const me = ctx.device!;
        const target = requireFamilyDevice(ctx, b.deviceId);
        const ok = await verify(me.pub, statements.endorse(me.family_id, target.id, target.pub, target.role), b.sig);
        if (!ok) throw new HttpError(400, 'Signature check failed.');
        store.addEndorsement(target.id, me.id, b.sig);
        hub.notifyFamily(me.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    'POST /api/devices/rename': {
      auth: 'any',
      handler(ctx) {
        const b = parse(S.Rename, ctx.body);
        const me = ctx.device!;
        if (me.role !== 'parent' && b.deviceId !== me.id) throw new HttpError(403, 'Only a parent can do that.');
        requireFamilyDevice(ctx, b.deviceId);
        store.rename(b.deviceId, b.name);
        hub.notifyFamily(me.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    'POST /api/devices/remove': {
      auth: 'any',
      handler(ctx) {
        const b = parse(S.RemoveDevice, ctx.body);
        const me = ctx.device!;
        if (me.role !== 'parent' && b.deviceId !== me.id) throw new HttpError(403, 'Only a parent can do that.');
        const target = requireFamilyDevice(ctx, b.deviceId);
        const others = store.familyDevices(me.family_id).filter((d) => d.approved && d.id !== target.id);
        if (target.approved === 1 && !others.length) throw new HttpError(409, 'This is the last device in your family. To leave, delete the family instead.');
        store.removeDevice(target.id);
        if (target.id === me.id) clearDeviceCookie(ctx.req, ctx.res, cfg);
        hub.disconnectDevice(target.id);
        hub.notifyFamily(me.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    'POST /api/family/delete': {
      auth: 'member',
      handler(ctx) {
        parse(S.Empty, ctx.body);
        const me = ctx.device!;
        // A baby screen may only close a family it is alone in (when it joins another family).
        if (me.role !== 'parent' && store.familyDevices(me.family_id).some((d) => d.id !== me.id)) {
          throw new HttpError(403, 'Only a parent can do that.');
        }
        hub.disconnectFamily(me.family_id);
        store.deleteFamily(me.family_id);
        clearDeviceCookie(ctx.req, ctx.res, cfg);
        return { ok: true };
      },
    },
  };

  async function readJson(req: IncomingMessage): Promise<unknown> {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpError(415, 'Expected JSON.');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > 16 * 1024) throw new HttpError(413, 'Request too large.');
      chunks.push(chunk as Buffer);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'Invalid JSON.'); }
  }

  function json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  async function api(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    const route = routes[`${req.method} ${pathname}`];
    if (!route) throw new HttpError(404, 'Not found.');
    const ip = clientIp(req, cfg);
    if (!limits.api.take(ip)) throw new HttpError(429, 'Too many requests. Please slow down.');
    if (req.method !== 'GET' && !isSameOrigin(req, cfg)) throw new HttpError(403, 'Cross-site request blocked.');
    const body = req.method === 'POST' ? await readJson(req) : undefined;
    let device: DeviceRow | undefined;
    if (route.auth !== 'none') {
      const token = readDeviceToken(req, cfg);
      device = token ? store.deviceByToken(hashToken(token)) : undefined;
      if (!device) throw new HttpError(401, 'This device is not set up.');
      if (route.auth === 'parent' && (device.role !== 'parent' || device.approved !== 1)) throw new HttpError(403, 'Only a parent can do that.');
      if (route.auth === 'member' && device.approved !== 1) throw new HttpError(403, 'This device is waiting for approval.');
    }
    const result = await route.handler({ req, res, ip, body, device });
    json(res, 200, result);
  }

  async function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string, method: string): Promise<void> {
    if (method !== 'GET' && method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
    const rel = APP_PATHS.has(pathname) ? '/index.html' : pathname;
    const file = path.join(cfg.publicDir, path.normalize(rel));
    if (!file.startsWith(cfg.publicDir + path.sep)) throw new HttpError(404, 'Not found.');
    let data: Buffer;
    try { data = await fs.readFile(file); } catch { throw new HttpError(404, 'Not found.'); }
    if (rel === '/index.html') {
      const nonce = crypto.randomBytes(16).toString('base64');
      securityHeaders(req, res, cfg, nonce);
      data = Buffer.from(data.toString('utf8').replaceAll('__STYLE_NONCE__', nonce));
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': pathname.startsWith('/fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(method === 'HEAD' ? undefined : data);
  }

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    securityHeaders(req, res, cfg);
    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      if (pathname === '/healthz') return json(res, 200, { ok: true });
      if (pathname.startsWith('/api/')) await api(req, res, pathname);
      else await serveStatic(req, res, pathname, req.method ?? 'GET');
    } catch (e) {
      const err = e instanceof HttpError ? e : new HttpError(500, 'Something went wrong on our side. Please try again.');
      if (!(e instanceof HttpError)) console.error('Unhandled error on', req.method, pathname, (e as Error).message);
      if (res.headersSent) { res.end(); return; }
      if (pathname.startsWith('/api/')) json(res, err.status, { error: err.message });
      else { res.writeHead(err.status, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(err.message); }
    }
  };
}
