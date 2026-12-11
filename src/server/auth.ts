// Parent accounts: password hashing, two-step codes (TOTP), recovery codes,
// short-lived sign-in tickets, and Google sign-in (OpenID Connect with PKCE).
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { Config } from './config.js';

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number, opts: crypto.ScryptOptions) => Promise<Buffer>;

// ---------- passwords ----------
// scrypt with N = 2^15, r = 8 (32 MiB per hash): slow for attackers, fine for a small server.
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(pw.normalize('NFKC'), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64url');
  const got = await scrypt(pw.normalize('NFKC'), Buffer.from(salt, 'base64url'), want.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** Spends the same time as a real check, so "no such account" and "wrong password" look alike. */
let dummy: Promise<string> | null = null;
export async function fakePasswordCheck(pw: string): Promise<void> {
  dummy ??= hashPassword('not-a-real-password');
  await checkPassword(pw, await dummy);
}

const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', '1234567890', '12345678910', 'qwertyuiop', 'qwerty1234',
  'iloveyou12', 'letmein123', 'welcome123', 'football12', 'baseball12', 'monkey1234', 'sunshine12', 'princess12',
  'babygirl12', 'babyboy123', 'mybaby1234', 'peekaboo12', 'peekaboo123', 'abcdefghij', 'abc1234567', 'aaaaaaaaaa',
  'trustno1234', 'dragon1234', 'superman12', 'starwars12', '0987654321', '1111111111', '1q2w3e4r5t', 'zaq12wsxcde',
]);

/** A reason the password is too weak, or null when it is fine. */
export function passwordProblem(pw: string, email: string): 'short' | 'common' | 'email' | null {
  if (pw.length < 10) return 'short';
  const low = pw.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(pw) || /^(0123456789|1234567890)/.test(pw)) return 'common';
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 4 && low.includes(local)) return 'email';
  return null;
}

// ---------- recovery codes ----------
const B32 = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // no look-alike characters

/** 20 characters (about 98 bits), shown as XXXXX-XXXXX-XXXXX-XXXXX. Stored only as a hash. */
export function newRecoveryCode(): string {
  const bytes = crypto.randomBytes(20);
  const chars = [...bytes].map((b) => B32[b % B32.length]).join('');
  return chars.match(/.{5}/g)!.join('-');
}

export function hashRecoveryCode(code: string): string {
  return crypto.createHash('sha256').update('peekaboo/recovery/v1:' + code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
}

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- two-step codes (TOTP, RFC 6238) ----------
const RFC4648 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += RFC4648[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += RFC4648[(value << (5 - bits)) & 31];
  return out;
}

function unbase32(s: string): Buffer {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const i = RFC4648.indexOf(c);
    if (i < 0) continue;
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function newTotpSecret(): string { return base32(crypto.randomBytes(20)); }

export function totpUri(secret: string, email: string): string {
  return `otpauth://totp/${encodeURIComponent('Peekaboo:' + email)}?secret=${secret}&issuer=Peekaboo&algorithm=SHA1&digits=6&period=30`;
}

function hotp(secret: Buffer, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', secret).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 1_000_000).padStart(6, '0');
}

/** Steps already used per account, so a code can't be used twice. */
const usedSteps = new Map<string, number>();

/** Checks a 6-digit code, allowing 30 seconds of clock difference either way. */
export function checkTotp(secret: string, code: string, accountId: string, now = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const key = unbase32(secret);
  const step = Math.floor(now / 30_000);
  for (const s of [step, step - 1, step + 1]) {
    const want = Buffer.from(hotp(key, s)), got = Buffer.from(code);
    if (crypto.timingSafeEqual(want, got)) {
      if ((usedSteps.get(accountId) ?? -1) >= s) return false;
      usedSteps.set(accountId, s);
      if (usedSteps.size > 10_000) usedSteps.clear();
      return true;
    }
  }
  return false;
}

export function totpNow(secret: string, now = Date.now()): string { return hotp(unbase32(secret), Math.floor(now / 30_000)); }

// ---------- sign-in tickets ----------
// After a correct password (or Google), the browser gets a ticket in a short-lived cookie.
// The ticket is then spent to give this device its own access token, after any two-step code.
export interface Ticket { accountId: string; expires: number; needsTwoStep: boolean }

export class Tickets {
  private map = new Map<string, Ticket>();

  issue(accountId: string, needsTwoStep: boolean): string {
    const token = crypto.randomBytes(32).toString('base64url');
    this.sweep();
    this.map.set(hash(token), { accountId, needsTwoStep, expires: Date.now() + 10 * 60_000 });
    return token;
  }

  get(token: string | null): Ticket | undefined {
    if (!token) return undefined;
    const t = this.map.get(hash(token));
    return t && t.expires > Date.now() ? t : undefined;
  }

  passTwoStep(token: string): void {
    const t = this.get(token);
    if (t) t.needsTwoStep = false;
  }

  spend(token: string): void { this.map.delete(hash(token)); }

  /** Ends every ticket of an account (after a password change or account deletion). */
  revokeAccount(accountId: string): void {
    for (const [k, v] of this.map) if (v.accountId === accountId) this.map.delete(k);
  }

  private sweep(): void {
    const now = Date.now();
    if (this.map.size < 1000) return;
    for (const [k, v] of this.map) if (v.expires <= now) this.map.delete(k);
  }
}

const hash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

// ---------- Google sign-in (OpenID Connect, authorization code flow with PKCE) ----------
export interface GoogleState { state: string; nonce: string; verifier: string; intent: 'signin' | 'link'; accountId: string | null; at: number }

export function googleStart(cfg: Config, intent: 'signin' | 'link', accountId: string | null): { url: string; state: GoogleState } {
  const g = cfg.google!;
  const state: GoogleState = {
    state: crypto.randomBytes(24).toString('base64url'),
    nonce: crypto.randomBytes(24).toString('base64url'),
    verifier: crypto.randomBytes(48).toString('base64url'),
    intent, accountId, at: Date.now(),
  };
  const challenge = crypto.createHash('sha256').update(state.verifier).digest('base64url');
  const q = new URLSearchParams({
    client_id: g.clientId,
    redirect_uri: `${cfg.publicUrl}/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state: state.state,
    nonce: state.nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, state };
}

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }
let jwks: { at: number; keys: Jwk[] } | null = null;

async function googleKeys(force = false): Promise<Jwk[]> {
  if (!force && jwks && Date.now() - jwks.at < 3600_000) return jwks.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('Google keys unavailable');
  const body = await r.json() as { keys: Jwk[] };
  jwks = { at: Date.now(), keys: body.keys };
  return body.keys;
}

export interface GoogleIdentity { sub: string; email: string; name: string }

/** Verifies an ID token: RS256 signature with Google's published keys, issuer, audience, expiry and nonce. */
export async function verifyGoogleIdToken(cfg: Config, idToken: string, nonce: string, now = Date.now()): Promise<GoogleIdentity> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('bad token');
  const [h, p, s] = parts as [string, string, string];
  const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8')) as { alg: string; kid: string };
  if (header.alg !== 'RS256') throw new Error('bad token algorithm');
  let key = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!key) key = (await googleKeys(true)).find((k) => k.kid === header.kid);
  if (!key) throw new Error('unknown signing key');
  const pub = crypto.createPublicKey({ key: { kty: key.kty, n: key.n, e: key.e }, format: 'jwk' });
  if (!crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), pub, Buffer.from(s, 'base64url'))) throw new Error('bad signature');
  const c = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as Record<string, unknown>;
  const sec = Math.floor(now / 1000);
  if (c.iss !== 'https://accounts.google.com' && c.iss !== 'accounts.google.com') throw new Error('bad issuer');
  if (c.aud !== cfg.google!.clientId) throw new Error('bad audience');
  if (typeof c.exp !== 'number' || c.exp < sec - 60) throw new Error('expired');
  if (typeof c.iat !== 'number' || c.iat > sec + 300) throw new Error('issued in the future');
  if (typeof c.nonce !== 'string' || !sameHash(c.nonce, nonce)) throw new Error('bad nonce');
  if (c.email_verified !== true || typeof c.email !== 'string' || typeof c.sub !== 'string') throw new Error('email not verified');
  const name = typeof c.given_name === 'string' ? c.given_name : typeof c.name === 'string' ? c.name : c.email.split('@')[0]!;
  return { sub: c.sub, email: c.email.toLowerCase(), name: name.slice(0, 40) };
}

export async function googleExchange(cfg: Config, code: string, verifier: string): Promise<string> {
  const g = cfg.google!;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: g.clientId, client_secret: g.clientSecret, code, code_verifier: verifier,
      grant_type: 'authorization_code', redirect_uri: `${cfg.publicUrl}/auth/google/callback`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error('Google sign-in failed');
  const body = await r.json() as { id_token?: string };
  if (!body.id_token) throw new Error('Google sign-in failed');
  return body.id_token;
}

// ---------- device labels ----------
/** A coarse "Browser on System" label; the full User-Agent is never stored. */
export function agentLabel(ua: string | undefined): string | null {
  if (!ua) return null;
  const os = /iPad|Macintosh.*Mobile/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : null;
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  if (!os && !browser) return null;
  return [browser, os].filter(Boolean).join(' on ');
}
