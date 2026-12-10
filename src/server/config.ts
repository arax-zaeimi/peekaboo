import path from 'node:path';

const env = process.env;
const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export interface Config {
  port: number;
  host: string;
  production: boolean;
  /** Read client IP and protocol from X-Forwarded-* (only behind your own reverse proxy). */
  trustProxy: boolean;
  dataDir: string;
  publicDir: string;
  stunUrls: string[];
  turnUrls: string[];
  turnSecret: string;
  turnTtlSec: number;
  /** Optional self-signed HTTPS port for testing phones on the local network. */
  devHttpsPort: number | null;
  inviteTtlMs: number;
  /** Invite links sent to another parent last longer than codes shown on screen. */
  linkTtlMs: number;
  /** Requests allowed per IP: new families per hour, invite look-ups per 10 minutes, API calls per minute. */
  limits: { family: number; invite: number; api: number };
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const cfg: Config = {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? '0.0.0.0',
    production: env.NODE_ENV === 'production',
    trustProxy: env.TRUST_PROXY === '1',
    dataDir: path.resolve(env.DATA_DIR ?? 'data'),
    publicDir: path.resolve(env.PUBLIC_DIR ?? 'public'),
    stunUrls: list(env.STUN_URLS ?? 'stun:stun.l.google.com:19302'),
    turnUrls: list(env.TURN_URLS),
    turnSecret: env.TURN_SECRET ?? '',
    turnTtlSec: 3600,
    devHttpsPort: env.DEV_HTTPS_PORT ? Number(env.DEV_HTTPS_PORT) : null,
    inviteTtlMs: 10 * 60 * 1000,
    linkTtlMs: 24 * 60 * 60 * 1000,
    limits: { family: 10, invite: 20, api: 120 },
    ...overrides,
  };
  if (cfg.turnUrls.length && cfg.turnSecret.length < 32) {
    throw new Error('TURN_SECRET must be at least 32 characters when TURN_URLS is set.');
  }
  return cfg;
}
