// The browser's platform: IndexedDB keeps the non-extractable device key, and cookies carry the tokens.
import { generateDeviceKey, type DeviceKey } from '../../shared/crypto.js';
import { setPlatform } from './platform.js';
import { kv, requestPersistence } from './store.js';

setPlatform({
  kv,
  keys: {
    load: async () => (await kv.get<DeviceKey>('identity')) ?? null,
    make: generateDeviceKey,
    save: async (key) => { await kv.set('identity', key); await requestPersistence(); },
  },
  clearPrefs: () => {
    try { Object.keys(localStorage).filter((k) => k.startsWith('pkb.')).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  },
  server: { url: '', headers: () => ({}), granted: () => {} },
});
