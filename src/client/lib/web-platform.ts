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
  server: {
    url: '',
    headers: () => ({}),
    granted: () => {},
    socket: () => new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`),
  },
  // Closing the tab hangs up a call at once, so the baby screen stops showing this parent straight away.
  onHide: (fn) => {
    window.addEventListener('pagehide', fn);
    return () => window.removeEventListener('pagehide', fn);
  },
  // Phones suspend background pages: reconnect at once when the page is back in front.
  onWake: (fn) => {
    const visible = () => { if (document.visibilityState === 'visible') fn(); };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('pageshow', visible);
    window.addEventListener('online', fn);
    return () => {
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('pageshow', visible);
      window.removeEventListener('online', fn);
    };
  },
});
