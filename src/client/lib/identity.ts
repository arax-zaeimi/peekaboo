// This device's identity, the family's trusted keys, and the pairing protocol.
//
// Trust model: a device trusts another device only if
//   (a) it was in the roster MAC-verified with the invite code it scanned, or
//   (b) a family device it already trusts signed an endorsement for it.
// Baby screens endorse too: a parent connects by scanning the code on the baby screen.
// Trusted public keys are pinned locally. The server is only a messenger:
// it can drop or delay messages but cannot make a device trust a new key.
import {
  generateDeviceKey, guestSecretFrom, importGuestKey, guestFragment, inviteKeys, mac, macVerify, newGuestKey, newInviteCode, sign, statements, verify, type DeviceKey,
} from '../../shared/crypto.js';
import type { DeviceInfo, GuestOpenResponse, GuestPermission, MeResponse, OpenInviteResponse, PendingClaim, Role, RosterEntry } from '../../shared/protocol.js';
import { api } from './api.js';
import { kv, requestPersistence } from './store.js';

export type Identity = DeviceKey;

export interface FamilyDevice extends DeviceInfo { trusted: boolean }

type TrustMap = Record<string, RosterEntry>;
/** Codes this device handed out. `auto`: approve a verified claim without asking (the person is right here). */
type InviteMap = Record<string, { code: string; keepUntil: number; auto?: boolean }>;

export async function loadIdentity(): Promise<Identity | null> {
  try { return (await kv.get<Identity>('identity')) ?? null; } catch { return null; }
}

async function newIdentity(): Promise<Identity> {
  const id = await generateDeviceKey();
  await kv.clear();
  await kv.set('identity', id);
  await requestPersistence();
  return id;
}

export async function forgetDevice(): Promise<void> {
  try { await kv.clear(); } catch { /* ignore */ }
  try { Object.keys(localStorage).filter((k) => k.startsWith('pkb.')).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
}

async function pin(entries: RosterEntry[]): Promise<void> {
  const t = (await kv.get<TrustMap>('trust')) ?? {};
  for (const e of entries) t[e.id] = { id: e.id, pub: e.pub, role: e.role };
  await kv.set('trust', t);
}

/**
 * Works out which family devices this device can trust, and pins newly verified ones.
 * Guests are trusted only through a parent's guest signature that names their end time and what
 * they may do (so a server cannot add to it), and
 * only until then; they are never pinned.
 */
export async function resolveTrust(me: MeResponse, identity: Identity, now = Date.now()): Promise<FamilyDevice[]> {
  const pinned = (await kv.get<TrustMap>('trust')) ?? {};
  pinned[identity.id] = { id: identity.id, pub: identity.pub, role: me.device.role };
  const ok = new Map<string, DeviceInfo>();
  const members = me.devices.filter((d) => d.role !== 'guest');
  for (const d of members) {
    const p = pinned[d.id];
    if (p && p.pub === d.pub && p.role === d.role) ok.set(d.id, d);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const d of members) {
      if (ok.has(d.id)) continue;
      for (const e of d.endorsements) {
        const signer = ok.get(e.signer);
        if (!signer || signer.role === 'guest') continue;
        if (await verify(signer.pub, statements.endorse(me.device.familyId, d.id, d.pub, d.role), e.sig)) {
          ok.set(d.id, d);
          grew = true;
          break;
        }
      }
    }
  }
  // Keep only devices that are still in the family.
  const next: TrustMap = {};
  for (const d of ok.values()) next[d.id] = { id: d.id, pub: d.pub, role: d.role };
  await kv.set('trust', next);

  for (const d of me.devices) {
    if (d.role !== 'guest' || !d.expiresAt || d.expiresAt <= now) continue;
    for (const e of d.endorsements) {
      const signer = ok.get(e.signer);
      if (signer?.role !== 'parent') continue;
      if (await verify(signer.pub, statements.guest(me.device.familyId, d.id, d.pub, d.expiresAt, d.allow ?? []), e.sig)) { ok.set(d.id, d); break; }
    }
  }
  return me.devices.map((d) => ({ ...d, trusted: ok.has(d.id) }));
}

/** A guest trusts exactly the devices in the roster that its link proved. Nothing is stored. */
export function guestTrust(me: MeResponse, roster: RosterEntry[]): FamilyDevice[] {
  const ok = new Map(roster.map((r) => [r.id, r]));
  return me.devices.map((d) => {
    const r = ok.get(d.id);
    return { ...d, trusted: d.id === me.device.id || (!!r && r.pub === d.pub && r.role === d.role) };
  });
}

// ---------- founding a family (normally by the baby screen) ----------
export async function createFamily(name: string, role: Role): Promise<void> {
  const id = await newIdentity();
  await api.createFamily({ pub: id.pub, name, role });
}

// ---------- inviter side ----------
export interface InviteOptions {
  /** 'long' for a link sent to someone (24 hours), 'short' for a code on screen (10 minutes). */
  ttl?: 'short' | 'long';
  /** Approve a verified claim straight away. */
  auto?: boolean;
  /** Use this code instead of a fresh random one (for adopting a baby screen). */
  code?: string;
}

export async function createInvite(familyId: string, devices: FamilyDevice[], role: Role, opts: InviteOptions = {}): Promise<{ code: string; lookupId: string; expiresAt: number }> {
  const code = opts.code ?? newInviteCode();
  const { lookupId, macKey } = await inviteKeys(code);
  const roster = devices.filter((d) => d.trusted && d.role !== 'guest').map((d) => ({ id: d.id, pub: d.pub, role: d.role }));
  const rosterMac = await mac(macKey, statements.roster(familyId, role, roster));
  const { expiresAt } = await api.createInvite({ lookupId, role, roster, rosterMac, ttl: opts.ttl ?? 'short' });
  const invites = (await kv.get<InviteMap>('invites')) ?? {};
  for (const [k, v] of Object.entries(invites)) if (v.keepUntil < Date.now()) delete invites[k];
  invites[lookupId] = { code, keepUntil: Math.max(expiresAt, Date.now()) + 86_400_000, auto: opts.auto };
  await kv.set('invites', invites);
  return { code, lookupId, expiresAt };
}

/** Withdraws a code that is no longer on screen. */
export async function cancelInvite(lookupId: string): Promise<void> {
  try { await api.cancelInvite(lookupId); } catch { /* it expires anyway */ }
  await dropInvite(lookupId);
}

/** The code this device showed for an invite, if it still has it. */
export async function inviteCode(lookupId: string): Promise<string | undefined> {
  return ((await kv.get<InviteMap>('invites')) ?? {})[lookupId]?.code;
}

/** The code a parent uses to bring a baby screen into its family: derived from the code the baby screen showed. */
export function adoptionCode(babyCode: string): string {
  return `${babyCode}/adopt`;
}

export interface ClaimReview { claim: PendingClaim; verified: boolean; auto: boolean }

/** Devices that used this device's invites. `verified` means they really hold the code we showed. */
export async function reviewClaims(): Promise<ClaimReview[]> {
  const { claims } = await api.pending();
  const invites = (await kv.get<InviteMap>('invites')) ?? {};
  return Promise.all(claims.map(async (claim) => {
    const inv = invites[claim.lookupId];
    if (!inv) return { claim, verified: false, auto: false };
    const { macKey } = await inviteKeys(inv.code);
    const d = claim.device;
    return { claim, verified: await macVerify(macKey, statements.join(claim.lookupId, d.id, d.pub, d.role), claim.joinMac), auto: !!inv.auto };
  }));
}

export async function approveClaim(identity: Identity, familyId: string, claim: PendingClaim): Promise<void> {
  const d = claim.device;
  const sig = await sign(identity.privateKey, statements.endorse(familyId, d.id, d.pub, d.role));
  await api.endorse(d.id, sig);
  await pin([{ id: d.id, pub: d.pub, role: d.role }]);
  await dropInvite(claim.lookupId);
}

export async function denyClaim(claim: PendingClaim): Promise<void> {
  await api.remove(claim.device.id);
  await dropInvite(claim.lookupId);
}

async function dropInvite(lookupId: string): Promise<void> {
  const invites = (await kv.get<InviteMap>('invites')) ?? {};
  delete invites[lookupId];
  await kv.set('invites', invites);
}

// ---------- joining side ----------
export interface OpenedInvite { code: string; lookupId: string; macKey: CryptoKey; info: OpenInviteResponse }

/** True when a parent of another family may bring this baby screen into theirs: it has no parents yet. */
export function canAdopt(inv: OpenedInvite): boolean {
  return inv.info.inviterRole === 'baby' && inv.info.role === 'parent' && !inv.info.roster.some((d) => d.role === 'parent');
}

export class TamperedInviteError extends Error {}

export async function openInvite(code: string): Promise<OpenedInvite> {
  const { lookupId, macKey } = await inviteKeys(code);
  const info = await api.openInvite(lookupId);
  const ok = await macVerify(macKey, statements.roster(info.familyId, info.role, info.roster), info.rosterMac);
  if (!ok) throw new TamperedInviteError('This invitation could not be verified. Ask for a new code.');
  return { code, lookupId, macKey, info };
}

export async function joinFamily(inv: OpenedInvite, name: string): Promise<void> {
  const id = await newIdentity();
  const joinMac = await mac(inv.macKey, statements.join(inv.lookupId, id.id, id.pub, inv.info.role));
  await api.claimInvite({ lookupId: inv.lookupId, pub: id.pub, name, joinMac });
  await pin(inv.info.roster);
}

/**
 * A parent of another family moves into the invite's family. This browser gets a new device key
 * for the new family; the old one is kept until the server has accepted the move, so a failure
 * leaves this phone as it was.
 */
export async function moveToFamily(inv: OpenedInvite, name: string): Promise<void> {
  const id = await generateDeviceKey();
  const joinMac = await mac(inv.macKey, statements.join(inv.lookupId, id.id, id.pub, 'parent'));
  await api.moveToFamily({ lookupId: inv.lookupId, pub: id.pub, name, joinMac });
  await kv.clear();
  await kv.set('identity', id);
  await requestPersistence();
  await pin(inv.info.roster);
}

/**
 * A signed-in parent device that a baby screen does not trust yet scanned that baby screen's
 * code. It trusts the screen from the verified roster, and proves it holds the code so the
 * screen endorses it in turn.
 */
export async function vouch(inv: OpenedInvite, identity: Identity): Promise<void> {
  const joinMac = await mac(inv.macKey, statements.join(inv.lookupId, identity.id, identity.pub, 'parent'));
  await api.vouch(inv.lookupId, joinMac);
  await pin(inv.info.roster);
}

/** Puts a freshly made device key in place of any old one (after signing in on this browser). */
export async function freshIdentity(): Promise<Identity> {
  return newIdentity();
}

// ---------- guest links ----------
export interface GuestLink { url: string; deviceId: string; expiresAt: number }

/**
 * Makes a view-only link to some baby screens. A fresh key pair is made for the guest; this
 * parent signs "this key may watch until T"; the private part rides in the link's #fragment,
 * which browsers never send to a server. The baby screens check the signature and the time.
 */
export async function createGuestLink(identity: Identity, familyId: string, devices: FamilyDevice[], babyIds: string[], label: string, minutes: number, allow: GuestPermission[] = []): Promise<GuestLink> {
  const { key, d } = await newGuestKey();
  const expiresAt = Date.now() + minutes * 60_000;
  const sig = await sign(identity.privateKey, statements.guest(familyId, key.id, key.pub, expiresAt, allow));
  const { lookupId, macKey } = await inviteKeys('guest/' + d);
  const me = devices.find((x) => x.id === identity.id);
  const roster: RosterEntry[] = devices
    .filter((x) => x.trusted && x.role === 'baby' && babyIds.includes(x.id))
    .map((x) => ({ id: x.id, pub: x.pub, role: x.role }));
  if (me) roster.push({ id: me.id, pub: me.pub, role: 'parent' });
  const rosterMac = await mac(macKey, statements.roster(familyId, 'guest', roster));
  const r = await api.createShare({ lookupId, pub: key.pub, sig, label, minutes, expiresAt, roster, rosterMac, allow });
  return { url: `${location.origin}/guest#${guestFragment(d)}`, deviceId: r.deviceId, expiresAt: r.expiresAt };
}

export interface OpenedGuest { identity: Identity; info: GuestOpenResponse }

/** Opens a guest link: checks the roster against the link's secret and rebuilds the guest key. */
export async function openGuestLink(fragment: string): Promise<OpenedGuest> {
  const d = guestSecretFrom(fragment);
  if (!d) throw new TamperedInviteError('This link is not complete. Ask the parents to send it again.');
  const { lookupId, macKey } = await inviteKeys('guest/' + d);
  const info = await api.openGuest(lookupId);
  const ok = await macVerify(macKey, statements.roster(info.familyId, 'guest', info.roster), info.rosterMac);
  const identity = ok ? await importGuestKey(d, info.guest.pub) : null;
  if (!identity || identity.id !== info.guest.id) throw new TamperedInviteError('This link could not be verified. Ask the parents for a new one.');
  return { identity, info };
}
