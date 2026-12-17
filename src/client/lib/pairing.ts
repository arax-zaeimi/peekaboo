// What scanning a code means for this device, and bringing a new baby screen into a family.
// Shared by the web's Connect view and the phone app's connect screen.
import { inviteKeys } from '../../shared/crypto.js';
import type { MeResponse } from '../../shared/protocol.js';
import { api } from './api.js';
import { adoptionCode, approveClaim, canAdopt, createInvite, reviewClaims, vouch, type OpenedInvite } from './identity.js';
import type { Session } from './session.js';

/** join: not in a family yet. same: already in this family. adopt: a new baby screen to bring in. move: this parent was invited into another family. other: nothing to do. */
export type Pairing = 'join' | 'same' | 'adopt' | 'move' | 'other';

/**
 * Says what an opened invite means for this device. A parent phone that a baby screen does not
 * trust yet (signed in with an account) is vouched for here: the code proves it is in the room,
 * and the baby screen endorses it in turn.
 */
export async function routePairing(inv: OpenedInvite, me: MeResponse | null, session?: Session): Promise<Pairing> {
  if (!me) return 'join';
  if (inv.info.familyId === me.device.familyId) {
    if (session && me.device.role === 'parent' && inv.info.inviterRole === 'baby' && inv.info.role === 'parent') {
      await vouch(inv, session.identity).catch(() => {});
      void session.refresh();
    }
    return 'same';
  }
  if (me.device.role === 'parent' && session && canAdopt(inv)) return 'adopt';
  // A parent of another family was invited as a parent: offer to move into that family.
  if (me.device.role === 'parent' && me.device.approved && session && inv.info.role === 'parent') return 'move';
  return 'other';
}

/**
 * A parent scanned a new baby screen that has no parents yet: bring it into this family.
 * This device makes an invite from a code derived from the one the baby screen shows, so only
 * the baby screen (which knows its own code) can use it, and this device approves it at once.
 * Returns the baby screen's name once it is in the family as a trusted device, or null if it
 * did not show up in time.
 */
export async function adoptBabyScreen(inv: OpenedInvite, session: Session, timeoutMs = 60_000): Promise<string | null> {
  const before = new Set(session.devices.map((d) => d.id));
  const mine = await createInvite(session.familyId, session.devices, 'baby', { code: adoptionCode(inv.code), auto: true });
  await api.adopt((await inviteKeys(inv.code)).lookupId);
  // Approve the baby screen when it claims the invite (another part of the app may get there
  // first), and finish once it shows up in the family as a trusted device.
  for (const until = Date.now() + timeoutMs; Date.now() < until;) {
    await new Promise((r) => setTimeout(r, 1500));
    for (const r of await reviewClaims().catch(() => [])) {
      if (r.claim.lookupId === mine.lookupId && r.verified) await approveClaim(session.identity, session.familyId, r.claim).catch(() => {});
    }
    await session.refresh();
    const added = session.devices.find((d) => !before.has(d.id) && d.role === 'baby' && d.trusted);
    if (added) return added.name;
  }
  return null;
}
