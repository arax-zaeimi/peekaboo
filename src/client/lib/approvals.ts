// New devices waiting for a parent's say-so: devices that used one of this device's codes, and
// sign-ins from another account device that no one has vouched for yet. Shared by the web and the phone.
import { useEffect, useRef, useState } from 'react';
import { sign, statements } from '../../shared/crypto.js';
import { api } from './api.js';
import { approveClaim, reviewClaims, type ClaimReview, type FamilyDevice } from './identity.js';
import type { Session } from './session.js';

/**
 * Devices that used one of this device's codes. Verified claims from codes made to be approved
 * straight away (adding a baby screen) are approved here; the rest wait for a tap.
 * `connected` is told about each device approved here; `arrived` when someone new shows up.
 */
export function useApprovals(s: Session, on: { connected?: (name: string) => void; arrived?: () => void } = {}): ClaimReview[] {
  const [list, setList] = useState<ClaimReview[]>([]);
  const callbacks = useRef(on);
  callbacks.current = on;
  useEffect(() => {
    let dead = false;
    const run = async () => {
      const all = await reviewClaims().catch(() => []);
      for (const r of all.filter((x) => x.verified && x.auto)) {
        await approveClaim(s.identity, s.familyId, r.claim).then(() => callbacks.current.connected?.(r.claim.device.name)).catch(() => {});
      }
      if (!dead) setList(all.filter((x) => !(x.verified && x.auto)));
    };
    void run();
    const off = s.sig.on((m) => {
      if (m.t === 'invite-claimed' || m.t === 'devices-changed') void run();
      if (m.t === 'invite-claimed' || m.t === 'new-sign-in') callbacks.current.arrived?.();
    });
    return () => { dead = true; off(); };
  }, [s]);
  return list;
}

/** Account devices signed in somewhere new that no one has vouched for yet. */
export function newSignIns(s: Session): FamilyDevice[] {
  return s.devices.filter((d) => d.role === 'parent' && d.approved && !d.trusted && d.id !== s.identity.id && !!d.accountName);
}

/**
 * True when no family device has vouched for this one yet and it wasn't the first in the
 * family, so baby screens may not show it video until it's confirmed.
 */
export function unconfirmed(s: Session): boolean {
  const me = s.device(s.identity.id);
  if (!me || me.endorsements.length) return false;
  return s.devices.some((d) => d.role !== 'guest' && d.id !== me.id && d.createdAt < me.createdAt);
}

/** Vouches for an account device that signed in somewhere new, so baby screens will show it video. */
export async function allowSignIn(s: Session, d: FamilyDevice): Promise<void> {
  await api.endorse(d.id, await sign(s.identity.privateKey, statements.endorse(s.familyId, d.id, d.pub, d.role)));
  await s.refresh();
}
