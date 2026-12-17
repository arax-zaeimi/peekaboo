// A phone (or any app device) in memory: the same pieces mobile/src/platform.ts provides.
// Each one has its own key, storage and tokens; `use()` makes it the device the shared client code acts as.
import WebSocket from 'ws';
import { generateDeviceKey, type DeviceKey } from '../src/shared/crypto.js';
import { setPlatform, type Grants } from '../src/client/lib/platform.js';
import { base } from './helpers.js';

export function phone() {
  const values = new Map<string, unknown>();
  let key: DeviceKey | null = null;
  const tokens: { token?: string; ticket?: string } = {};
  const headers = (): Record<string, string> => ({
    'x-peekaboo-app': '1',
    ...(tokens.token ? { authorization: `Bearer ${tokens.token}` } : {}),
    ...(tokens.ticket ? { 'x-peekaboo-ticket': tokens.ticket } : {}),
  });
  const use = () => setPlatform({
    kv: {
      get: async <T>(k: string) => values.get(k) as T | undefined,
      set: async (k, v) => { values.set(k, v); },
      clear: async () => { values.clear(); },
    },
    keys: { load: async () => key, make: generateDeviceKey, save: async (k) => { key = k; } },
    clearPrefs: () => {},
    server: {
      url: base,
      headers,
      granted: (g: Grants) => {
        if (g.ticket) tokens.ticket = g.ticket;
        if (g.token) { tokens.token = g.token; tokens.ticket = undefined; }
      },
      // The phone adds its token as a header when it opens the socket.
      socket: () => new WebSocket(base.replace('http', 'ws') + '/ws', { headers: headers() }) as unknown as globalThis.WebSocket,
    },
    onWake: () => () => {},
    onHide: () => () => {},
  });
  use();
  return { tokens, use };
}
