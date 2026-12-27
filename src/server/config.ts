import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const env = process.env;
const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export type AiProvider = 'anthropic' | 'openai';

/** The Google service account that sends alerts to phones. The URLs differ only in tests. */
export interface FcmAccount { projectId: string; clientEmail: string; privateKey: string; authUrl: string; sendUrl: string }

export interface Config {
  port: number;
  host: string;
  production: boolean;
  /** Read client IP and protocol from X-Forwarded-* (only behind your own reverse proxy). */
  trustProxy: boolean;
  dataDir: string;
  publicDir: string;
  /** The site's public address, e.g. https://peekaboo.example.com (needed for Google sign-in). */
  publicUrl: string | null;
  stunUrls: string[];
  turnUrls: string[];
  turnSecret: string;
  turnTtlSec: number;
  /** Optional self-signed HTTPS port for testing phones on the local network. */
  devHttpsPort: number | null;
  inviteTtlMs: number;
  /** Invite links sent to another parent last longer than codes shown on screen. */
  linkTtlMs: number;
  /** 64 hex characters: the key that encrypts baby records at rest. */
  dataKey: string;
  google: { clientId: string; clientSecret: string } | null;
  ai: {
    provider: AiProvider | null;
    anthropicKey: string;
    anthropicModel: string;
    openaiKey: string;
    openaiModel: string;
    /** AI requests per family per day. */
    perDay: number;
  };
  /**
   * The family song library. Files go to a private S3 bucket when SONGS_BUCKET is set,
   * else to the data folder (development, tests).
   */
  songs: { bucket: string | null; region: string; accessKeyId: string; secretAccessKey: string; maxBytes: number; familyBytes: number; maxCount: number };
  /** Sends alerts to parents' phones while the app is closed. Null: that is off. */
  fcm: FcmAccount | null;
  /** Emails of the people who may open the admin page (they also need two-step sign-in or Google on their account). */
  adminEmails: string[];
  /** Requests allowed per IP: new families per hour, invite look-ups per 10 minutes, API calls per minute, sign-in attempts per 10 minutes. */
  limits: { family: number; invite: number; api: number; auth: number };
}

/**
 * The data key. In production it must come from DATA_KEY (kept outside the database volume).
 * For local development a key is created once in the data folder.
 */
function dataKey(production: boolean, dataDir: string): string {
  if (env.DATA_KEY) return env.DATA_KEY.trim();
  if (production) throw new Error('DATA_KEY is required in production (64 hex characters; openssl rand -hex 32).');
  const file = path.join(dataDir, 'dev-data-key');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* create it */ }
  const key = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, key, { mode: 0o600 });
  return key;
}

function aiProvider(): AiProvider | null {
  const want = (env.AI_PROVIDER ?? '').trim().toLowerCase();
  if (want === 'anthropic' || want === 'claude') return env.ANTHROPIC_API_KEY ? 'anthropic' : null;
  if (want === 'openai' || want === 'gpt') return env.OPENAI_API_KEY ? 'openai' : null;
  if (env.ANTHROPIC_API_KEY) return 'anthropic';
  if (env.OPENAI_API_KEY) return 'openai';
  return null;
}

/**
 * FCM_SERVICE_ACCOUNT is the service account's JSON key file in base64. A broken value turns these
 * alerts off (and says so in the log) instead of keeping the whole server from starting.
 */
export function fcmAccount(value: string | undefined): FcmAccount | null {
  if (!value?.trim()) return null;
  try {
    const k = JSON.parse(Buffer.from(value.trim(), 'base64').toString('utf8')) as Record<string, unknown>;
    const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = k;
    if (typeof projectId !== 'string' || typeof clientEmail !== 'string' || typeof privateKey !== 'string') throw new Error('incomplete');
    crypto.createPrivateKey(privateKey);
    return { projectId, clientEmail, privateKey, authUrl: 'https://oauth2.googleapis.com/token', sendUrl: 'https://fcm.googleapis.com' };
  } catch {
    console.error('FCM_SERVICE_ACCOUNT is not a service account key in base64. Alerts to phones are off.');
    return null;
  }
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const production = overrides.production ?? env.NODE_ENV === 'production';
  const dataDir = path.resolve(overrides.dataDir ?? env.DATA_DIR ?? 'data');
  const cfg: Config = {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? '0.0.0.0',
    production,
    trustProxy: env.TRUST_PROXY === '1',
    dataDir,
    publicDir: path.resolve(env.PUBLIC_DIR ?? 'public'),
    publicUrl: env.PUBLIC_URL ? env.PUBLIC_URL.replace(/\/+$/, '') : null,
    stunUrls: list(env.STUN_URLS ?? 'stun:stun.l.google.com:19302'),
    turnUrls: list(env.TURN_URLS),
    turnSecret: env.TURN_SECRET ?? '',
    turnTtlSec: 3600,
    devHttpsPort: env.DEV_HTTPS_PORT ? Number(env.DEV_HTTPS_PORT) : null,
    inviteTtlMs: 10 * 60 * 1000,
    linkTtlMs: 24 * 60 * 60 * 1000,
    dataKey: overrides.dataKey ?? dataKey(production, dataDir),
    google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID.trim(), clientSecret: env.GOOGLE_CLIENT_SECRET.trim() } : null,
    ai: {
      provider: aiProvider(),
      anthropicKey: env.ANTHROPIC_API_KEY ?? '',
      anthropicModel: env.ANTHROPIC_MODEL || 'claude-opus-5-5',
      openaiKey: env.OPENAI_API_KEY ?? '',
      openaiModel: env.OPENAI_MODEL || 'gpt-5',
      perDay: Number(env.AI_PER_DAY ?? 30),
    },
    fcm: fcmAccount(env.FCM_SERVICE_ACCOUNT),
    adminEmails: list(env.ADMIN_EMAILS).map((e) => e.toLowerCase()),
    songs: {
      bucket: env.SONGS_BUCKET?.trim() || null,
      region: env.SONGS_REGION?.trim() || 'ca-central-1',
      accessKeyId: env.SONGS_ACCESS_KEY_ID?.trim() ?? '',
      secretAccessKey: env.SONGS_SECRET_ACCESS_KEY?.trim() ?? '',
      maxBytes: 15 * 1024 * 1024,
      familyBytes: 300 * 1024 * 1024,
      maxCount: 100,
    },
    limits: { family: 10, invite: 20, api: 240, auth: 20 },
    ...overrides,
  };
  if (cfg.turnUrls.length && cfg.turnSecret.length < 32) {
    throw new Error('TURN_SECRET must be at least 32 characters when TURN_URLS is set.');
  }
  if (cfg.google && !cfg.publicUrl) throw new Error('PUBLIC_URL is required for Google sign-in (for example https://peekaboo.example.com).');
  if (cfg.publicUrl && !/^https?:\/\/[^/]+$/.test(cfg.publicUrl)) throw new Error('PUBLIC_URL must be like https://peekaboo.example.com');
  return cfg;
}
