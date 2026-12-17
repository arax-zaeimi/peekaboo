// The phone's platform for the shared client code (see src/client/lib/platform.ts). Import this first.
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  server: { url: SERVER_URL, headers: authHeaders, granted },
});
