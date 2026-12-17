// Guest links: a parent shares a live view of a baby screen with someone who has no account.
//
// The parent's device makes a fresh key pair for the guest and signs "this key may watch
// until T" (and, if the parent chose, "may also change the screen, talk or take photos"). The private key travels in the link's #fragment (never sent to the server).
// The baby screen checks that signature and the time itself, so even a misbehaving server
// cannot extend a guest's access. Parents can end a link at any time.
import { fingerprint, statements, verify } from '../shared/crypto.js';
import type { GuestOpenResponse, GuestPermission, RosterEntry } from '../shared/protocol.js';
import { HttpError, parse, type Deps, type Routes } from './http.js';
import * as S from './schemas.js';
import { hashToken, newToken, grantDeviceToken } from './security.js';

const MAX_SHARES = 20;

export function shareRoutes(d: Deps): Routes {
  const { store, hub, cfg, limits } = d;

  return {
    'POST /api/shares': {
      auth: 'parent',
      async handler(ctx) {
        const b = parse(S.CreateShare, ctx.body);
        const me = ctx.device!;
        const now = Date.now();
        if (Math.abs(b.expiresAt - (now + b.minutes * 60_000)) > 2 * 60_000) throw new HttpError(400, 'Check the clock on this device and try again.');
        if (store.familyShares(me.family_id).length >= MAX_SHARES) throw new HttpError(429, 'Too many open guest links. End some first.');
        const id = await fingerprint(b.pub);
        if (store.deviceExists(id)) throw new HttpError(409, 'Please try again.');
        if (!(await verify(me.pub, statements.guest(me.family_id, id, b.pub, b.expiresAt, b.allow), b.sig))) throw new HttpError(400, 'Signature check failed.');
        // The roster may list only this family's baby screens and the parent sharing.
        const family = new Map(store.familyDevices(me.family_id).map((x) => [x.id, x]));
        const babyIds: string[] = [];
        for (const r of b.roster as RosterEntry[]) {
          const x = family.get(r.id);
          if (!x || x.pub !== r.pub || x.role !== r.role || (r.role === 'parent' && r.id !== me.id)) throw new HttpError(400, 'That request was not valid.');
          if (r.role === 'baby') babyIds.push(r.id);
        }
        if (!babyIds.length) throw new HttpError(400, 'Choose a baby screen to share.');
        store.createShare({
          lookupId: b.lookupId, familyId: me.family_id, device: { id, pub: b.pub, tokenHash: hashToken(newToken()) },
          label: b.label, roster: b.roster, rosterMac: b.rosterMac, babyIds, createdBy: me.id, endorsement: b.sig, expiresAt: b.expiresAt, allow: [...b.allow].sort(),
        });
        hub.notifyFamily(me.family_id, { t: 'devices-changed' });
        return { deviceId: id, expiresAt: b.expiresAt };
      },
    },

    'GET /api/shares': { auth: 'parent', handler: (ctx) => ({ shares: store.familyShares(ctx.device!.family_id) }) },

    'POST /api/shares/revoke': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.DeviceRef, ctx.body);
        const share = store.shareByDevice(b.deviceId);
        if (!share || share.family_id !== ctx.device!.family_id) throw new HttpError(404, 'That link has already ended.');
        store.removeDevice(b.deviceId);
        hub.disconnectDevice(b.deviceId);
        hub.notifyFamily(share.family_id, { t: 'devices-changed' });
        return { ok: true };
      },
    },

    /** A guest opens a link. No account: the link is the permission, until it ends. */
    'POST /api/guest/open': {
      auth: 'none',
      handler(ctx): GuestOpenResponse {
        if (!limits.invite.take(ctx.ip)) throw new HttpError(429, 'Too many attempts. Please wait 10 minutes.');
        const b = parse(S.OpenShare, ctx.body);
        const share = store.liveShare(b.lookupId);
        const dv = share ? store.device(share.device_id) : undefined;
        if (!share || !dv) throw new HttpError(404, 'This link has ended. Ask the parents for a new one.');
        // Whoever opens the link last is the one watching; an earlier viewer is disconnected.
        const token = newToken();
        store.setGuestToken(dv.id, hashToken(token));
        hub.disconnectDevice(dv.id);
        grantDeviceToken(ctx.req, ctx.res, cfg, token, share.expires_at);
        hub.notifyFamily(share.family_id, { t: 'devices-changed' });
        return {
          familyId: share.family_id, label: share.label, expiresAt: share.expires_at,
          roster: JSON.parse(share.roster) as RosterEntry[], rosterMac: share.roster_mac, guest: { id: dv.id, pub: dv.pub },
          allow: JSON.parse(share.allow) as GuestPermission[],
        };
      },
    },
  };
}
