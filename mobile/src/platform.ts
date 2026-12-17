// The phone's platform for the shared client code (see src/client/lib/platform.ts). Import this first.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { setPlatform, type KV } from '../../src/client/lib/platform';
import { SERVER_URL } from './config';
import { loadKey, makeKey, saveKey } from './device-key';
import { authHeaders, granted } from './tokens';

const PREFIX = 'kv.';

const kv: KV = {
  get: async <T>(key: string) => {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  },
  set: (key, value) => AsyncStorage.setItem(PREFIX + key, JSON.stringify(value)),
  clear: async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    await AsyncStorage.multiRemove(keys);
  },
};

setPlatform({
  kv,
  keys: { load: loadKey, make: makeKey, save: saveKey },
  clearPrefs: () => {},
  server: {
    url: SERVER_URL,
    headers: authHeaders,
    granted,
    // React Native lets a socket carry headers (a third argument the browser version does not have).
    socket: () => new (WebSocket as unknown as new (url: string, protocols: undefined, options: { headers: Record<string, string> }) => WebSocket)(
      `${SERVER_URL.replace(/^http/, 'ws')}/ws`, undefined, { headers: authHeaders() },
    ),
  },
  onWake: (fn) => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') fn(); });
    return () => sub.remove();
  },
  // A call ends when the app leaves the front: the phone cannot keep it going in the background.
  onHide: (fn) => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'background') fn(); });
    return () => sub.remove();
  },
});
