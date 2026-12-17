// This phone's signing key, kept in the system keychain (Keychain on iOS, Keystore-backed storage on Android).
// The web app keeps a key the browser can never export. A phone cannot ask the keychain for
// that with these libraries, so the key is made exportable, saved once, and from then on
// loaded as a non-extractable key: nothing in the running app can read it back out.
import * as SecureStore from 'expo-secure-store';
import { b64u, fingerprint, type DeviceKey } from '../../src/shared/crypto';

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const KEY = 'device-key';
// Never copied to another phone through a backup: a device key must belong to one device.
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

const exportable = new WeakMap<DeviceKey, JsonWebKey>();

const importPrivate = (jwk: JsonWebKey) => crypto.subtle.importKey('jwk', jwk, ECDSA, false, ['sign']);

export async function makeKey(): Promise<DeviceKey> {
  const pair = (await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const pub = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
  const key: DeviceKey = { id: await fingerprint(pub), pub, privateKey: await importPrivate(jwk) };
  exportable.set(key, jwk);
  return key;
}

/** Saves a key made by `makeKey`, replacing any saved before. */
export async function saveKey(key: DeviceKey): Promise<void> {
  const jwk = exportable.get(key);
  if (!jwk) throw new Error('Only a key made on this phone can be saved.');
  await SecureStore.setItemAsync(KEY, JSON.stringify({ jwk, pub: key.pub }), OPTIONS);
}

export async function loadKey(): Promise<DeviceKey | null> {
  const raw = await SecureStore.getItemAsync(KEY, OPTIONS);
  if (!raw) return null;
  const { jwk, pub } = JSON.parse(raw) as { jwk: JsonWebKey; pub: string };
  return { id: await fingerprint(pub), pub, privateKey: await importPrivate(jwk) };
}
