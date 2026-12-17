// Spending a sign-in ticket: this device becomes a parent device of the account's family.
import type { BabyProfile } from '../../shared/care.js';
import { api, ApiError } from './api.js';
import { freshIdentity, loadIdentity } from './identity.js';

/**
 * Registers this device's key for the signed-in account. Reuses the key already here when it can
 * (signing back in), so the family keeps recognising this device. `baby` is needed only when the
 * account has no family yet.
 */
export async function completeSignIn(deviceName: string, baby?: BabyProfile): Promise<void> {
  let id = await loadIdentity();
  if (!id) id = await freshIdentity();
  try {
    await api.complete({ pub: id.pub, name: deviceName, baby });
  } catch (e) {
    // The key here belongs to another device record (another account, or a baby screen): start fresh.
    if (!(e instanceof ApiError && e.status === 409)) throw e;
    id = await freshIdentity();
    await api.complete({ pub: id.pub, name: deviceName, baby });
  }
}
