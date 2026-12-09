// This device's identity, the family's trusted keys, and the pairing protocol.
//
// Trust model: a device trusts another device only if
//   (a) it was in the roster MAC-verified with the invite code it scanned, or
//   (b) a parent device it already trusts signed an endorsement for it.
// Trusted public keys are pinned locally. The server is only a messenger:
// it can drop or delay messages but cannot make a device trust a new key.
import {
  generateDeviceKey, inviteKeys, mac, macVerify, newInviteCode, sign, statements, verify, type DeviceKey,
} from '../../shared/crypto.js';
import type { DeviceInfo, MeResponse, OpenInviteResponse, PendingClaim, Role, RosterEntry } from '../../shared/protocol.js';
import { api } from './api.js';
import { kv, requestPersistence } from './store.js';

export type Identity = DeviceKey;

export interface FamilyDevice extends DeviceInfo { trusted: boolean }

type TrustMap = Record<string, RosterEntry>;
type InviteMap = Record<string, { code: string; keepUntil: number }>;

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

/** Works out which family devices this device can trust, and pins newly verified ones. */
export async function resolveTrust(me: MeResponse, identity: Identity): Promise<FamilyDevice[]> {
  const pinned = (await kv.get<TrustMap>('trust')) ?? {};
  pinned[identity.id] = { id: identity.id, pub: identity.pub, role: me.device.role };
  const ok = new Map<string, DeviceInfo>();
  for (const d of me.devices) {
    const p = pinned[d.id];
    if (p && p.pub === d.pub && p.role === d.role) ok.set(d.id, d);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const d of me.devices) {
      if (ok.has(d.id)) continue;
      for (const e of d.endorsements) {
        const signer = ok.get(e.signer);
        if (signer?.role !== 'parent') continue;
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
  return me.devices.map((d) => ({ ...d, trusted: ok.has(d.id) }));
}

// ---------- founding a family ----------
export async function createFamily(name: string): Promise<void> {
  const id = await newIdentity();
  await api.createFamily({ pub: id.pub, name });
}

// ---------- inviter side ----------
export async function createInvite(familyId: string, devices: FamilyDevice[], role: Role): Promise<{ code: string; lookupId: string; expiresAt: number }> {
  const code = newInviteCode();
  const { lookupId, macKey } = await inviteKeys(code);
  const roster = devices.filter((d) => d.trusted).map((d) => ({ id: d.id, pub: d.pub, role: d.role }));
  const rosterMac = await mac(macKey, statements.roster(familyId, role, roster));
  const { expiresAt } = await api.createInvite({ lookupId, role, roster, rosterMac });
  const invites = (await kv.get<InviteMap>('invites')) ?? {};
  for (const [k, v] of Object.entries(invites)) if (v.keepUntil < Date.now()) delete invites[k];
  invites[lookupId] = { code, keepUntil: Date.now() + 86_400_000 };
  await kv.set('invites', invites);
  return { code, lookupId, expiresAt };
}

export interface ClaimReview { claim: PendingClaim; verified: boolean }

/** Devices that used this device's invites. `verified` means they really hold the code we showed. */
export async function reviewClaims(): Promise<ClaimReview[]> {
  const { claims } = await api.pending();
  const invites = (await kv.get<InviteMap>('invites')) ?? {};
  return Promise.all(claims.map(async (claim) => {
    const inv = invites[claim.lookupId];
    if (!inv) return { claim, verified: false };
    const { macKey } = await inviteKeys(inv.code);
    const d = claim.device;
    return { claim, verified: await macVerify(macKey, statements.join(claim.lookupId, d.id, d.pub, d.role), claim.joinMac) };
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
