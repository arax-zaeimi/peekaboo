import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fingerprint, statements, verify } from '../shared/crypto.js';
import type { AccountInfo, IceResponse, MeResponse, OpenInviteResponse } from '../shared/protocol.js';
import { isAdmin } from './admin.js';
import { agentLabel } from './auth.js';
import type { DeviceRow } from './db.js';
import { DAY_MS, HANDLED, HttpError, parse, type Ctx, type Deps, type Routes } from './http.js';
import { accountRoutes, googleCallback, googleStartHandler } from './routes-account.js';
import { adminRoutes } from './routes-admin.js';
import { careRoutes } from './routes-care.js';
import { pushRoutes } from './routes-push.js';
import { shareRoutes } from './routes-share.js';
import { songRoutes } from './routes-songs.js';
import * as S from './schemas.js';
import {
  endDeviceToken, clientIp, extendDeviceCookie, grantDeviceToken, grantsOf, hashToken, isApp, isSameOrigin, newToken, readDeviceToken, securityHeaders, turnCredentials,
} from './security.js';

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
const APP_PATHS = new Set(['/', '/pair', '/join', '/guest', '/car', '/admin', '/index.html']);

export function accountInfo(d: Deps, accountId: string | null): AccountInfo | null {
  const a = accountId ? d.store.account(accountId) : undefined;
  return a ? { id: a.id, email: a.email, name: a.name, hasPassword: !!a.password_hash, google: !!a.google_sub, twoStep: !!a.totp, admin: isAdmin(d.cfg, a) } : null;
}

/** The parent's sign-in end date under the family's rule. */
export function parentExpiry(d: Deps, familyId: string): number {
  return Date.now() + d.store.settings(familyId).sessionDays * DAY_MS;
}

export function createApp(deps: Deps) {
  const { store, hub, cfg, limits } = deps;

  const requireFamilyDevice = (ctx: Ctx, id: string): DeviceRow => {
    const dv = store.device(id);
    if (!dv || dv.family_id !== ctx.device!.family_id) throw new HttpError(404, 'That device is not in your family.');
    return dv;
  };

  const me = (dv: DeviceRow): MeResponse => {
    const all = store.familyDevices(dv.family_id);
    const device = { id: dv.id, role: dv.role, name: dv.name, familyId: dv.family_id, approved: dv.approved === 1, expiresAt: dv.expires_at };
    if (dv.role === 'guest') {
      // A guest sees only itself and the baby screens it was given; no parent names, no settings.
      const share = store.shareByDevice(dv.id);
      const babies = new Set<string>(share ? JSON.parse(share.baby_ids) as string[] : []);
      return { device, devices: all.filter((x) => x.id === dv.id || babies.has(x.id)).map((x) => ({ ...x, accountName: null, agent: null })), account: null, settings: null };
    }
    const parent = dv.role === 'parent' && dv.approved === 1;
    // A baby screen sees only the guests whose link includes it, so it can check their permission itself.
    const shares = dv.role === 'baby' ? store.familyShares(dv.family_id) : [];
    const sharedWith = (guestId: string) => new Set(shares.find((x) => x.deviceId === guestId)?.babyIds ?? []);
    return {
      device,
      devices: dv.role === 'parent' ? all : all.filter((x) => x.role !== 'guest' || sharedWith(x.id).has(dv.id)).map((x) => ({ ...x, accountName: null, agent: null })),
      account: parent ? accountInfo(deps, dv.account_id) : null,
      settings: parent ? store.settings(dv.family_id) : null,
    };
  };

  const core: Routes = {
    'POST /api/family': {
      auth: 'none',
      async handler(ctx) {
        if (!limits.family.take(ctx.ip)) throw new HttpError(429, 'Too many attempts. Please wait a while.');
        const b = parse(S.CreateFamily, ctx.body);
        // Parents now start a family by creating an account; a family started here is a baby screen's.
        if (b.role !== 'baby') throw new HttpError(403, 'Create an account to start as a parent.');
        const id = await fingerprint(b.pub);
        if (store.deviceExists(id)) throw new HttpError(409, 'This device is already set up.');
        const token = newToken();
        const familyId = crypto.randomBytes(16).toString('base64url');
        store.createFamily(familyId, { id, name: b.name, pub: b.pub, role: b.role, tokenHash: hashToken(token), agent: agentLabel(ctx.req.headers['user-agent']) });
        grantDeviceToken(ctx.req, ctx.res, cfg, token);
        return { id, familyId };
      },
    },

    'GET /api/me': { auth: 'viewer', handler: (ctx): MeResponse => me(ctx.device!) },

    'GET /api/features': {
      auth: 'none',
      handler: () => ({ google: !!cfg.google, ai: deps.ai.available, aiProvider: deps.ai.available ? cfg.ai.provider : null, push: deps.push.available }),
    },

    'GET /api/ice': {
      auth: 'viewer',
      handler(ctx): IceResponse {
        const servers: IceResponse['iceServers'] = [];
        if (cfg.stunUrls.length) servers.push({ urls: cfg.stunUrls });
        if (cfg.turnUrls.length) {
          // A guest's relay credentials end with its link.
          const dv = ctx.device!;
          const ttl = dv.role === 'guest' && dv.expires_at ? Math.max(60, Math.floor((dv.expires_at - Date.now()) / 1000)) : cfg.turnTtlSec;
          servers.push({ urls: cfg.turnUrls, ...turnCredentials(cfg, dv.id, Math.min(ttl, cfg.turnTtlSec)) });
        }
        return { iceServers: servers };
      },
    },

    'POST /api/invites': {
      auth: 'device',
      handler(ctx) {
        const b = parse(S.CreateInvite, ctx.body);
        const dv = ctx.device!;
        // A baby screen shows a code so parents can connect; only a parent can add another baby screen.
        if (dv.role === 'baby' && b.role !== 'parent') throw new HttpError(403, 'Only a parent can do that.');
        if (store.activeInvites(dv.family_id) >= 8) throw new HttpError(429, 'Too many open invitations. Wait a few minutes.');
        const expiresAt = Date.now() + (b.ttl === 'long' ? cfg.linkTtlMs : cfg.inviteTtlMs);
        if (!store.createInvite({ lookupId: b.lookupId, role: b.role, roster: b.roster, rosterMac: b.rosterMac, familyId: dv.family_id, inviterId: dv.id, expiresAt })) {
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
        const inv = store.liveInvite(b.lookupId);
        const expiresAt = inv?.role === 'parent' ? parentExpiry(deps, inv.family_id) : null;
        const r = store.claimInvite(b.lookupId, { id, name: b.name, pub: b.pub, tokenHash: hashToken(token), expiresAt, agent: agentLabel(ctx.req.headers['user-agent']) }, b.joinMac);
        if (!r) throw new HttpError(404, 'This code has expired or was already used. Ask for a new one.');
        grantDeviceToken(ctx.req, ctx.res, cfg, token, r.role === 'parent' ? expiresAt : null);
        hub.notifyDevice(r.inviterId, { t: 'invite-claimed', lookupId: b.lookupId });
        hub.notifyFamily(r.familyId, { t: 'devices-changed' });
        return { id, familyId: r.familyId, role: r.role };
      },
    },

    // A parent of another family opened this family's invite and chose to move here (see
    // Store.completeMove). Like a claim, but this browser's old device and account come along
    // once a parent here approves.
    'GET /api/family/leave-preview': {
      auth: 'parent',
      handler: (ctx) => store.leavePreview(ctx.device!.id),
    },

    'POST /api/invites/move': {
      auth: 'parent',
      async handler(ctx) {
        if (!limits.invite.take(ctx.ip)) throw new HttpError(429, 'Too many attempts. Please wait 10 minutes.');
        const b = parse(S.ClaimInvite, ctx.body);
        const dv = ctx.device!;
        const id = await fingerprint(b.pub);
        if (store.deviceExists(id)) throw new HttpError(409, 'This device is already set up.');
        const inv = store.liveInvite(b.lookupId);
        if (inv?.family_id === dv.family_id) throw new HttpError(409, 'You are already in this family.');
        const token = newToken();
        const expiresAt = inv ? parentExpiry(deps, inv.family_id) : null;
        const r = store.claimInvite(b.lookupId, { id, name: b.name, pub: b.pub, tokenHash: hashToken(token), expiresAt, agent: agentLabel(ctx.req.headers['user-agent']) }, b.joinMac,
          { fromDevice: dv.id, fromFamily: dv.family_id, accountId: dv.account_id });
        if (!r) throw new HttpError(404, 'This code has expired or was already used. Ask for a new one.');
        grantDeviceToken(ctx.req, ctx.res, cfg, token, expiresAt);
        hub.notifyDevice(r.inviterId, { t: 'invite-claimed', lookupId: b.lookupId });
        hub.notifyFamily(r.familyId, { t: 'devices-changed' });
        return { id, familyId: r.familyId, role: r.role };
      },
    },

    'POST /api/invites/vouch': {
      auth: 'device',
      handler(ctx) {
        if (!limits.invite.take(ctx.ip)) throw new HttpError(429, 'Too many attempts. Please wait 10 minutes.');
        const b = parse(S.Vouch, ctx.body);
        const dv = ctx.device!;
        if (dv.role !== 'parent') throw new HttpError(403, 'Only a parent can do that.');
        const inviterId = store.vouchInvite(b.lookupId, dv.id, dv.family_id, b.joinMac);
        if (!inviterId) throw new HttpError(404, 'This code has expired or was already used. Ask for a new one.');
        hub.notifyDevice(inviterId, { t: 'invite-claimed', lookupId: b.lookupId });
        return { ok: true };
      },
    },

    'POST /api/invites/cancel': {
      auth: 'device',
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
        const dv = ctx.device!;
        const inv = store.liveInvite(b.lookupId);
        const baby = inv ? store.device(inv.inviter_id) : undefined;
        if (!inv || !baby || baby.role !== 'baby') throw new HttpError(404, 'This code has expired. Ask for a new one.');
        if (baby.family_id === dv.family_id) throw new HttpError(409, 'This baby screen is already in your family.');
        if (store.familyDevices(baby.family_id).some((x) => x.role === 'parent')) {
          throw new HttpError(409, 'This baby screen belongs to another family.');
        }
        hub.notifyDevice(baby.id, { t: 'adopt-offer', lookupId: b.lookupId });
        return { ok: true };
      },
    },

    'GET /api/invites/pending': {
      auth: 'device',
      handler: (ctx) => ({ claims: store.pendingClaims(ctx.device!.id) }),
    },

    'POST /api/endorse': {
      auth: 'device',
      async handler(ctx) {
        const b = parse(S.Endorse, ctx.body);
        const dv = ctx.device!;
        const target = requireFamilyDevice(ctx, b.deviceId);
        if (target.role === 'guest') throw new HttpError(400, 'Signature check failed.');
        const ok = await verify(dv.pub, statements.endorse(dv.family_id, target.id, target.pub, target.role), b.sig);
        if (!ok) throw new HttpError(400, 'Signature check failed.');
        store.addEndorsement(target.id, dv.id, b.sig);
        const moved = store.completeMove(target.id);
        if (moved) {
          for (const id of moved.removed) hub.disconnectDevice(id);
          if (moved.closed) hub.disconnectFamily(moved.from);
          else hub.notifyFamily(moved.from, { t: 'devices-changed' });
          if (moved.babies) hub.notifyFamily(moved.to, { t: 'care-changed', babyId: null });
        }
        hub.notifyFamily(dv.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    'POST /api/devices/rename': {
      auth: 'pending',
      handler(ctx) {
        const b = parse(S.Rename, ctx.body);
        const dv = ctx.device!;
        if (dv.role !== 'parent' && b.deviceId !== dv.id) throw new HttpError(403, 'Only a parent can do that.');
        requireFamilyDevice(ctx, b.deviceId);
        store.rename(b.deviceId, b.name);
        hub.notifyFamily(dv.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    'POST /api/devices/remove': {
      auth: 'pending',
      handler(ctx) {
        const b = parse(S.RemoveDevice, ctx.body);
        const dv = ctx.device!;
        if ((dv.role !== 'parent' || dv.approved !== 1) && b.deviceId !== dv.id) throw new HttpError(403, 'Only a parent can do that.');
        const target = requireFamilyDevice(ctx, b.deviceId);
        const others = store.familyDevices(dv.family_id).filter((x) => x.approved && x.role !== 'guest' && x.id !== target.id);
        if (target.approved === 1 && target.role !== 'guest' && !others.length) throw new HttpError(409, 'This is the last device in your family. To leave, delete the family instead.');
        store.removeDevice(target.id);
        if (target.id === dv.id) endDeviceToken(ctx.req, ctx.res, cfg);
        hub.disconnectDevice(target.id);
        hub.notifyFamily(dv.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    'POST /api/family/delete': {
      auth: 'device',
      handler(ctx) {
        parse(S.Empty, ctx.body);
        const dv = ctx.device!;
        // A baby screen may only close a family it is alone in (when it joins another family).
        if (dv.role !== 'parent' && store.familyDevices(dv.family_id).some((x) => x.id !== dv.id)) {
          throw new HttpError(403, 'Only a parent can do that.');
        }
        hub.disconnectFamily(dv.family_id);
        store.deleteFamily(dv.family_id);
        endDeviceToken(ctx.req, ctx.res, cfg);
        return { ok: true };
      },
    },
  };

  const routes: Routes = { ...core, ...accountRoutes(deps), ...careRoutes(deps), ...shareRoutes(deps), ...songRoutes(deps), ...pushRoutes(deps), ...adminRoutes(deps) };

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
    if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.writeHead(status, { 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  /** Keeps an active parent signed in: each use moves the end date forward (sliding expiry). */
  function slide(ctx: Ctx, dv: DeviceRow): void {
    if (dv.role !== 'parent') return;
    const policy = store.settings(dv.family_id).sessionDays * DAY_MS;
    const next = Date.now() + policy;
    if (dv.expires_at !== null && next - dv.expires_at < Math.min(DAY_MS, policy / 20)) return;
    store.extend(dv.id, next);
    dv.expires_at = next;
    const token = readDeviceToken(ctx.req, cfg);
    if (token) extendDeviceCookie(ctx.req, ctx.res, cfg, token, next);
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route) throw new HttpError(404, 'Not found.');
    const ip = clientIp(req, cfg);
    if (!limits.api.take(ip)) throw new HttpError(429, 'Too many requests. Please slow down.');
    if (req.method !== 'GET' && !isApp(req) && !isSameOrigin(req, cfg)) throw new HttpError(403, 'Cross-site request blocked.');
    const body = req.method === 'POST' ? await readJson(req) : undefined;
    let device: DeviceRow | undefined;
    if (route.auth !== 'none') {
      const token = readDeviceToken(req, cfg);
      device = token ? store.deviceByToken(hashToken(token)) : undefined;
      if (!device) throw new HttpError(401, 'This device is not set up.');
      const guest = device.role === 'guest';
      if (route.auth !== 'viewer' && guest) throw new HttpError(403, 'Guests can only watch.');
      if ((route.auth === 'parent' || route.auth === 'admin') && (device.role !== 'parent' || device.approved !== 1)) throw new HttpError(403, 'Only a parent can do that.');
      if (route.auth === 'admin' && !isAdmin(cfg, device.account_id ? store.account(device.account_id) : undefined)) throw new HttpError(403, 'Not allowed.');
      if (route.auth === 'device' && device.approved !== 1) throw new HttpError(403, 'This device is waiting for approval.');
    }
    const ctx: Ctx = { req, res, ip, body, query: url.searchParams, device };
    if (device) slide(ctx, device);
    const result = await route.handler(ctx);
    if (result === HANDLED) return;
    // An app client gets the tokens this call granted in the body (a browser got cookies instead).
    const granted = grantsOf(res);
    json(res, 200, granted && result && typeof result === 'object' ? { ...result, ...granted } : result);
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
      const url = new URL(req.url ?? '/', 'http://x');
      pathname = decodeURIComponent(url.pathname);
      if (pathname === '/healthz') return json(res, 200, { ok: true });
      if (pathname.startsWith('/api/')) await api(req, res, url);
      else if (pathname === '/auth/google/start') await googleStartHandler(deps, req, res, url);
      else if (pathname === '/auth/google/callback') await googleCallback(deps, req, res, url);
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
