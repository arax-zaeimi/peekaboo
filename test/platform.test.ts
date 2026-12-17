// The shared client code (api, identity, sign-in) running through a platform the way the phone app does:
// tokens kept by the platform, a saved key, the app header, and no cookies.
import { beforeEach, describe, expect, it } from 'vitest';
import { generateDeviceKey, randomId, type DeviceKey } from '../src/shared/crypto.js';
import { api } from '../src/client/lib/api.js';
import { loadIdentity, resolveTrust } from '../src/client/lib/identity.js';
import { setPlatform, type Grants } from '../src/client/lib/platform.js';
import { completeSignIn } from '../src/client/lib/sign-in.js';
import { BABY, PASSWORD, base, useServer } from './helpers.js';

useServer();

/** A phone in memory: the same pieces mobile/src/platform.ts provides. */
function phone() {
  const values = new Map<string, unknown>();
  let key: DeviceKey | null = null;
  const tokens: { token?: string; ticket?: string } = {};
  setPlatform({
    kv: {
      get: async <T>(k: string) => values.get(k) as T | undefined,
      set: async (k, v) => { values.set(k, v); },
      clear: async () => { values.clear(); },
    },
    keys: { load: async () => key, make: generateDeviceKey, save: async (k) => { key = k; } },
    clearPrefs: () => {},
    server: {
      url: base,
      headers: () => ({
        'x-peekaboo-app': '1',
        ...(tokens.token ? { authorization: `Bearer ${tokens.token}` } : {}),
        ...(tokens.ticket ? { 'x-peekaboo-ticket': tokens.ticket } : {}),
      }),
      granted: (g: Grants) => {
        if (g.ticket) tokens.ticket = g.ticket;
        if (g.token) { tokens.token = g.token; tokens.ticket = undefined; }
      },
    },
  });
  return { tokens };
}

describe('the shared client on a phone platform', () => {
  let tokens: ReturnType<typeof phone>['tokens'];
  const email = `phone-${randomId(6)}@example.com`.toLowerCase();
  beforeEach(() => { tokens = phone().tokens; });

  it('signs up, spends the ticket, and ends up a parent device whose key the server knows', async () => {
    await api.signup({ email, name: 'Sam', password: PASSWORD });
    expect(tokens.ticket).toBeTruthy();
    expect(await api.ticket()).toMatchObject({ email, hasFamily: false, twoStep: false });
    await completeSignIn('My phone', BABY);
    expect(tokens.token).toBeTruthy();
    expect(tokens.ticket).toBeUndefined();

    const me = await api.me();
    const id = (await loadIdentity())!;
    expect(me.device).toMatchObject({ id: id.id, role: 'parent', name: 'My phone', approved: true });
    expect(me.account?.email).toBe(email);
    const devices = await resolveTrust(me, id);
    expect(devices.find((d) => d.id === id.id)?.trusted).toBe(true);
  });

  it('signs in again on the same phone with the key it already has', async () => {
    const again = `again-${randomId(6)}@example.com`.toLowerCase();
    await api.signup({ email: again, name: 'Sam', password: PASSWORD });
    await completeSignIn('My phone', BABY);
    const first = (await api.me()).device.id;

    await api.logout();
    await expect(api.me()).rejects.toMatchObject({ status: 401 }); // the old token no longer works
    tokens.token = undefined; // the app drops it too

    await api.login({ email: again, password: PASSWORD });
    await completeSignIn('My phone'); // no baby needed: the account already has a family
    expect((await api.me()).device.id).toBe(first);
    expect((await api.me()).devices).toHaveLength(1);
  });

  it('adds a second phone with its own key to the same family', async () => {
    const shared = `two-${randomId(6)}@example.com`.toLowerCase();
    await api.signup({ email: shared, name: 'Sam', password: PASSWORD });
    await completeSignIn('First phone', BABY);
    const first = (await api.me()).device.id;

    phone(); // another phone: new storage, no key yet
    await api.login({ email: shared, password: PASSWORD });
    await completeSignIn('Second phone');
    const me = await api.me();
    expect(me.device.id).not.toBe(first);
    expect(me.devices.map((d) => d.id)).toContain(first);
    expect(me.devices).toHaveLength(2);
  });
});
