// Car mode remembers the other phone, so the next time needs one scan instead of two.
//
// Each phone keeps one lasting WebRTC certificate here, so its fingerprint stays the same from
// one car trip to the next. After two phones connect, they agree over their encrypted channel
// on the ICE username and password the parent's phone will use next time, and each keeps the
// other's fingerprint. Next time the car seat phone shows its code as always; it already knows
// everything else about the parent's phone, so once the parent's phone scans it, the phones find
// each other by themselves.
//
// What keeps a stranger out is the fingerprint, not the password: the car seat phone only
// accepts the encryption key it remembers, whose private half never leaves the parent's phone
// (an RTCCertificate's private key can't be read out, even by Peekaboo).
//
// Everything stays on the phone (IndexedDB), and "Forget" wipes it.
import { b64u, randomId } from '../../shared/crypto.js';
import { kv } from './store.js';

const KEY = 'car';
const YEAR = 365 * 86_400_000;
const MAX_SEATS = 5;

/** What one phone remembers about the other. `kind`: iPhone, Android phone… (shown in this phone's language). */
export interface Partner {
  kind: string;
  alg: string;
  /** The other phone's certificate fingerprint, base64url. */
  fp: string;
  /** The ICE username and password the parent's phone uses on the next quick connection. */
  ufrag: string;
  pwd: string;
  at: number;
}

interface Memory {
  cert?: RTCCertificate;
  /** On a car seat phone: the parent's phone it connects to without a second scan. */
  parent?: Partner;
  /** On a parent's phone: the car seat phones it remembers, newest first. */
  seats?: Partner[];
}

async function load(): Promise<Memory> {
  try { return (await kv.get<Memory>(KEY)) ?? {}; } catch { return {}; }
}

async function save(m: Memory): Promise<void> {
  try { await kv.set(KEY, m); } catch { /* private mode: nothing is remembered */ }
}

/** Hex "AB:CD:…" to base64url, the form fingerprints are kept and compared in. */
export function fpFromHex(hex: string): string {
  return b64u(Uint8Array.from(hex.split(':').map((h) => parseInt(h, 16))));
}

/** A short tag of a fingerprint, so a car seat code can say which parent's phone it expects. */
export function fpTag(fp: string): string {
  return fp.slice(0, 10);
}

/** This phone's lasting certificate (a new one if it has none, or it runs out within a day). */
export async function carCertificate(): Promise<RTCCertificate | undefined> {
  const m = await load();
  if (m.cert && m.cert.expires > Date.now() + 86_400_000) return m.cert;
  try {
    const cert = await RTCPeerConnection.generateCertificate({ name: 'ECDSA', namedCurve: 'P-256', expires: YEAR } as AlgorithmIdentifier);
    await save({ ...m, cert });
    return cert;
  } catch { return undefined; } // the browser picks a fresh one per connection, and nothing is remembered
}

/** This phone's own fingerprint, base64url. */
export function ownFp(cert: RTCCertificate | undefined): { alg: string; fp: string } | null {
  const f = cert?.getFingerprints?.()[0];
  return f?.algorithm && f.value ? { alg: f.algorithm.toLowerCase(), fp: fpFromHex(f.value) } : null;
}

export async function rememberedParent(): Promise<Partner | null> {
  return (await load()).parent ?? null;
}

export async function rememberParent(p: Partner): Promise<void> {
  await save({ ...(await load()), parent: p });
}

export async function rememberedSeat(fp: string): Promise<Partner | null> {
  return (await load()).seats?.find((s) => s.fp === fp) ?? null;
}

export async function rememberSeat(p: Partner): Promise<void> {
  const m = await load();
  await save({ ...m, seats: [p, ...(m.seats ?? []).filter((s) => s.fp !== p.fp)].slice(0, MAX_SEATS) });
}

/** Does this phone remember any other phone? */
export async function remembersAny(): Promise<boolean> {
  const m = await load();
  return !!m.parent || !!m.seats?.length;
}

/** Forgets every remembered phone and starts a new certificate, so old ones stop matching too. */
export async function forgetPhones(): Promise<void> {
  await save({});
}

/** Fresh ICE credentials for next time (ICE characters only; 16 and 32 characters long). */
export function newCredentials(): { ufrag: string; pwd: string } {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9]/g, '');
  return { ufrag: clean(randomId(24)).slice(0, 16).padEnd(16, 'a'), pwd: clean(randomId(48)).slice(0, 32).padEnd(32, 'b') };
}
