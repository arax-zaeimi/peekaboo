// Cryptography shared by the browser and the server (Web Crypto API only).
//
// Every device has an ECDSA P-256 key pair. The private key is created
// non-extractable and never leaves the device. A device's id is a hash of its
// public key, so the server cannot swap a key without changing the id.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

export function b64u(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64u(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Deterministic JSON: object keys sorted, undefined dropped. Used for everything we sign or MAC. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort()
    .map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
}

export function randomId(bytes = 16): string {
  return b64u(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Device id: first 32 characters (192 bits) of the SHA-256 of the raw public key. */
export async function fingerprint(pub: string): Promise<string> {
  return b64u(await subtle.digest('SHA-256', unb64u(pub))).slice(0, 32);
}

// ---------- invite codes ----------
// 12 Crockford base32 characters = 60 random bits, shown as XXXX-XXXX-XXXX.
// The code itself never reaches the server: the server only sees a lookup id
// derived from it, and the code also derives a MAC key that lets the two
// devices authenticate each other's keys even if the server is malicious.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newInviteCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => ALPHABET[b & 31]).join('');
}

export function normalizeCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{12}$/.test(c) ? c : null;
}

export function formatCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

export interface InviteKeys { lookupId: string; macKey: CryptoKey }

export async function inviteKeys(code: string): Promise<InviteKeys> {
  const base = await subtle.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const salt = enc.encode('peekaboo/invite/v1');
  const lookup = await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('lookup') }, base, 128);
  const macKey = await subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('mac') }, base,
    { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign', 'verify'],
  );
  return { lookupId: b64u(lookup), macKey };
}

export async function mac(key: CryptoKey, data: unknown): Promise<string> {
  return b64u(await subtle.sign('HMAC', key, enc.encode(canonical(data))));
}

export async function macVerify(key: CryptoKey, data: unknown, tag: string): Promise<boolean> {
  try { return await subtle.verify('HMAC', key, unb64u(tag), enc.encode(canonical(data))); } catch { return false; }
}

// ---------- device keys and signatures ----------
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;

export interface DeviceKey { id: string; pub: string; privateKey: CryptoKey }

export async function generateDeviceKey(): Promise<DeviceKey> {
  const kp = await subtle.generateKey(ECDSA, false, ['sign', 'verify']) as CryptoKeyPair;
  const pub = b64u(await subtle.exportKey('raw', kp.publicKey));
  return { id: await fingerprint(pub), pub, privateKey: kp.privateKey };
}

/**
 * The #fragment of a guest link. It ends in ".v1" so the link never ends in "-" or "_",
 * which chat apps often leave out of a link when they make it tappable.
 */
export function guestFragment(d: string): string {
  return `${d}.v1`;
}

/** Finds the 43-character secret in a guest link's #fragment, with or without the ".v1" ending. */
export function guestSecretFrom(fragment: string): string | null {
  let text = fragment;
  try { text = decodeURIComponent(fragment); } catch { /* keep it as it is */ }
  return text.split(/[^A-Za-z0-9_-]+/).find((part) => part.length === 43) ?? null;
}

/**
 * A key pair for a guest link. Its private part (`d`, 43 characters) goes in the link's
 * #fragment, so it is made extractable; the parent's copy is dropped as soon as the link exists.
 */
export async function newGuestKey(): Promise<{ key: DeviceKey; d: string }> {
  const kp = await subtle.generateKey(ECDSA, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = await subtle.exportKey('jwk', kp.privateKey);
  const pub = b64u(await subtle.exportKey('raw', kp.publicKey));
  const privateKey = await subtle.importKey('jwk', jwk, ECDSA, false, ['sign']);
  return { key: { id: await fingerprint(pub), pub, privateKey }, d: jwk.d! };
}

/** Rebuilds a guest's key from the link's `d` and its public key, and proves the two belong together. */
export async function importGuestKey(d: string, pub: string): Promise<DeviceKey | null> {
  try {
    const raw = unb64u(pub);
    if (raw.length !== 65 || raw[0] !== 4 || unb64u(d).length !== 32) return null;
    const jwk: JsonWebKey = { kty: 'EC', crv: 'P-256', d, x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33)), ext: false };
    const privateKey = await subtle.importKey('jwk', jwk, ECDSA, false, ['sign']);
    const probe = { t: 'guest-probe/v1', n: randomId(8) };
    if (!(await verify(pub, probe, await sign(privateKey, probe)))) return null;
    return { id: await fingerprint(pub), pub, privateKey };
  } catch {
    return null;
  }
}

export async function sign(privateKey: CryptoKey, data: unknown): Promise<string> {
  return b64u(await subtle.sign(SIG, privateKey, enc.encode(canonical(data))));
}

export async function verify(pub: string, data: unknown, sig: string): Promise<boolean> {
  try {
    const key = await subtle.importKey('raw', unb64u(pub), ECDSA, false, ['verify']);
    return await subtle.verify(SIG, key, unb64u(sig), enc.encode(canonical(data)));
  } catch {
    return false;
  }
}

/** The exact statements that get signed or MACed, defined once so both sides agree. */
export const statements = {
  roster: (familyId: string, role: string, roster: unknown) => ({ t: 'roster/v1', familyId, role, roster }),
  join: (lookupId: string, id: string, pub: string, role: string) => ({ t: 'join/v1', lookupId, id, pub, role }),
  endorse: (familyId: string, id: string, pub: string, role: string) => ({ t: 'endorse/v1', familyId, id, pub, role }),
  /**
   * A parent lets a guest key watch until `exp` (ms), and do the extra things in `allow`.
   * Baby screens check the time and the list themselves. A view-only link keeps the v1 form.
   */
  guest: (familyId: string, id: string, pub: string, exp: number, allow: readonly string[] = []) => (allow.length
    ? { t: 'guest/v2', familyId, id, pub, exp, allow: [...new Set(allow)].sort() }
    : { t: 'guest/v1', familyId, id, pub, exp }),
  sdp: (from: string, to: string, session: string, type: string, sdp: string, ts: number) =>
    ({ t: 'sdp/v1', from, to, session, type, sdp, ts }),
};
