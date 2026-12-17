import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TLSSocket } from 'node:tls';
import type { Config } from './config.js';

// ---------- device tokens ----------
// A random 256-bit token per device, kept in an HttpOnly cookie so page
// scripts can never read it. Only its SHA-256 hash is stored.
export const newToken = (): string => crypto.randomBytes(32).toString('base64url');
export const hashToken = (t: string): string => crypto.createHash('sha256').update(t).digest('hex');

export function isHttps(req: IncomingMessage, cfg: Config): boolean {
  if ((req.socket as TLSSocket).encrypted) return true;
  return cfg.trustProxy && req.headers['x-forwarded-proto'] === 'https';
}

// ---------- how a client carries its tokens ----------
// A browser keeps them in HttpOnly cookies. The phone app sends `X-Peekaboo-App: 1` instead: it keeps
// its tokens itself, gets them in the response body, and sends the device token as
// `Authorization: Bearer` and the sign-in ticket as `X-Peekaboo-Ticket`. In that mode cookies are
// neither read nor set, and the same-origin check is skipped. That check stops other websites from
// using a browser's cookies, and a web page on another site cannot send this header: the browser
// would first ask permission (a preflight request), and this server never grants it.
export const isApp = (req: IncomingMessage): boolean => req.headers['x-peekaboo-app'] === '1';

type Grants = { token?: string; ticket?: string };
const grants = new WeakMap<ServerResponse, Grants>();

/** What this response handed to an app client. The caller adds it to the JSON body. */
export const grantsOf = (res: ServerResponse): Grants | undefined => grants.get(res);

function grantFor(res: ServerResponse): Grants {
  let g = grants.get(res);
  if (!g) grants.set(res, (g = {}));
  return g;
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function bearer(req: IncomingMessage): string | null {
  const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
  return m ? m[1]! : null;
}

type CookieKind = 'device' | 'ticket' | 'google';
const COOKIE_NAMES: Record<CookieKind, string> = { device: 'pkb', ticket: 'pkb_t', google: 'pkb_g' };
const cookieName = (kind: CookieKind, secure: boolean) => (secure ? '__Host-' : '') + COOKIE_NAMES[kind];
const MAX_AGE = 400 * 24 * 3600; // browsers cap cookie lifetime at 400 days

function setCookie(req: IncomingMessage, res: ServerResponse, cfg: Config, kind: CookieKind, value: string, maxAgeSec: number, sameSite: 'Strict' | 'Lax'): void {
  const secure = isHttps(req, cfg);
  const prev = res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev : typeof prev === 'string' ? [prev] : [];
  const name = cookieName(kind, secure);
  res.setHeader('Set-Cookie', [...list.filter((c) => !c.startsWith(name + '=')),
    `${name}=${value}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${Math.max(0, Math.floor(maxAgeSec))}${secure ? '; Secure' : ''}`]);
}

function readCookie(req: IncomingMessage, cfg: Config, kind: CookieKind): string | null {
  const want = cookieName(kind, isHttps(req, cfg));
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === want) return part.slice(i + 1).trim();
  }
  return null;
}

function setDeviceCookie(req: IncomingMessage, res: ServerResponse, cfg: Config, token: string, expiresAt: number | null): void {
  const age = expiresAt ? Math.min(MAX_AGE, (expiresAt - Date.now()) / 1000) : MAX_AGE;
  setCookie(req, res, cfg, 'device', token, age, 'Strict');
}

/** Gives this device its access token. `expiresAt` follows the device's sign-in (none for baby screens). */
export function grantDeviceToken(req: IncomingMessage, res: ServerResponse, cfg: Config, token: string, expiresAt: number | null = null): void {
  if (isApp(req)) grantFor(res).token = token;
  else setDeviceCookie(req, res, cfg, token, expiresAt);
}

/** Moves a browser's cookie end date forward when its sign-in is extended. An app tracks no end date. */
export function extendDeviceCookie(req: IncomingMessage, res: ServerResponse, cfg: Config, token: string, expiresAt: number): void {
  if (!isApp(req)) setDeviceCookie(req, res, cfg, token, expiresAt);
}

/** Forgets the browser's token. An app drops its own copy. */
export function endDeviceToken(req: IncomingMessage, res: ServerResponse, cfg: Config): void {
  if (!isApp(req)) setCookie(req, res, cfg, 'device', '', 0, 'Strict');
}

export function readDeviceToken(req: IncomingMessage, cfg: Config): string | null {
  const v = isApp(req) ? bearer(req) : readCookie(req, cfg, 'device');
  return v && TOKEN.test(v) ? v : null;
}

/**
 * The sign-in ticket between "password correct" (or Google) and "this device is signed in".
 * SameSite=Lax because Google sends the browser back with a cross-site redirect; it is only
 * accepted by same-origin POSTs, which also check the Origin header.
 */
export function grantTicket(req: IncomingMessage, res: ServerResponse, cfg: Config, token: string): void {
  if (isApp(req)) grantFor(res).ticket = token;
  else setCookie(req, res, cfg, 'ticket', token, 600, 'Lax');
}

export function endTicket(req: IncomingMessage, res: ServerResponse, cfg: Config): void {
  if (!isApp(req)) setCookie(req, res, cfg, 'ticket', '', 0, 'Lax');
}

export function readTicket(req: IncomingMessage, cfg: Config): string | null {
  const h = req.headers['x-peekaboo-ticket'];
  const v = isApp(req) ? (typeof h === 'string' ? h : null) : readCookie(req, cfg, 'ticket');
  return v && TOKEN.test(v) ? v : null;
}

/** Google sign-in state (state, nonce, PKCE verifier), sealed by the server's key. */
export function setGoogleCookie(req: IncomingMessage, res: ServerResponse, cfg: Config, sealed: string | null): void {
  setCookie(req, res, cfg, 'google', sealed ?? '', sealed ? 600 : 0, 'Lax');
}

export function readGoogleCookie(req: IncomingMessage, cfg: Config): string | null {
  const v = readCookie(req, cfg, 'google');
  return v && v.length < 2000 && /^[A-Za-z0-9_.-]+$/.test(v) ? v : null;
}

function requestHost(req: IncomingMessage, cfg: Config): string | undefined {
  const fwd = cfg.trustProxy ? req.headers['x-forwarded-host'] : undefined;
  return (typeof fwd === 'string' ? fwd.split(',')[0]?.trim() : undefined) ?? req.headers.host;
}

/** Blocks cross-site requests and cross-site WebSocket hijacking: the Origin must be this site. */
export function isSameOrigin(req: IncomingMessage, cfg: Config): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const u = new URL(origin);
    return u.host === requestHost(req, cfg) && u.protocol === (isHttps(req, cfg) ? 'https:' : 'http:');
  } catch {
    return false;
  }
}

export function clientIp(req: IncomingMessage, cfg: Config): string {
  if (cfg.trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

/**
 * Sets the security headers. `styleNonce` is given only for the app page: the UI library adds a
 * small <style> element for dialogs, and only an element carrying this per-response nonce may.
 */
export function securityHeaders(req: IncomingMessage, res: ServerResponse, cfg: Config, styleNonce?: string): void {
  const https = isHttps(req, cfg);
  const host = requestHost(req, cfg) ?? '';
  const ws = `${https ? 'wss' : 'ws'}://${host}`;
  res.setHeader('Content-Security-Policy', [
    "default-src 'none'",
    "script-src 'self'",
    styleNonce ? `style-src 'self' 'nonce-${styleNonce}'` : "style-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    `connect-src 'self' ${ws}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), screen-wake-lock=(self), fullscreen=(self), geolocation=(), payment=(), usb=(), interest-cohort=()');
  if (https) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
}

// ---------- rate limiting (token bucket per key) ----------
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();

  constructor(private capacity: number, private windowMs: number) {}

  take(key: string, cost = 1): boolean {
    const now = Date.now();
    const b = this.buckets.get(key) ?? { tokens: this.capacity, at: now };
    b.tokens = Math.min(this.capacity, b.tokens + ((now - b.at) / this.windowMs) * this.capacity);
    b.at = now;
    const ok = b.tokens >= cost;
    if (ok) b.tokens -= cost;
    this.buckets.set(key, b);
    if (this.buckets.size > 50_000) this.sweep(now);
    return ok;
  }

  private sweep(now: number): void {
    for (const [k, b] of this.buckets) if (now - b.at > this.windowMs) this.buckets.delete(k);
  }
}

// ---------- TURN credentials (coturn "use-auth-secret" / TURN REST API) ----------
// Short-lived, per-device credentials, so the relay can only be used by paired devices.
export function turnCredentials(cfg: Config, deviceId: string, ttlSec = cfg.turnTtlSec): { username: string; credential: string } {
  const username = `${Math.floor(Date.now() / 1000) + ttlSec}:${deviceId}`;
  const credential = crypto.createHmac('sha1', cfg.turnSecret).update(username).digest('base64');
  return { username, credential };
}
