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

const cookieName = (secure: boolean) => (secure ? '__Host-pkb' : 'pkb');
const MAX_AGE = 400 * 24 * 3600; // browsers cap cookie lifetime at 400 days

export function setDeviceCookie(req: IncomingMessage, res: ServerResponse, cfg: Config, token: string): void {
  const secure = isHttps(req, cfg);
  res.setHeader('Set-Cookie', `${cookieName(secure)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`);
}

export function clearDeviceCookie(req: IncomingMessage, res: ServerResponse, cfg: Config): void {
  const secure = isHttps(req, cfg);
  res.setHeader('Set-Cookie', `${cookieName(secure)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`);
}

export function readDeviceToken(req: IncomingMessage, cfg: Config): string | null {
  const want = cookieName(isHttps(req, cfg));
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === want) {
      const v = part.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
    }
  }
  return null;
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
export function turnCredentials(cfg: Config, deviceId: string): { username: string; credential: string } {
  const username = `${Math.floor(Date.now() / 1000) + cfg.turnTtlSec}:${deviceId}`;
  const credential = crypto.createHmac('sha1', cfg.turnSecret).update(username).digest('base64');
  return { username, credential };
}
