import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { Ai } from './ai.js';
import { createApp } from './app.js';
import { Tickets } from './auth.js';
import { loadConfig, type Config } from './config.js';
import { Store } from './db.js';
import { Hub } from './hub.js';
import { Push } from './push.js';
import { RateLimiter } from './security.js';
import { songFiles } from './songs.js';
import { Vault } from './vault.js';

export interface Running { http: http.Server; https?: https.Server; store: Store; hub: Hub; push: Push; close(): Promise<void> }

export async function startServer(overrides: Partial<Config> = {}, dbFile?: string): Promise<Running> {
  const cfg = loadConfig(overrides);
  if (!dbFile) fs.mkdirSync(cfg.dataDir, { recursive: true });
  const vault = new Vault(cfg.dataKey);
  const store = new Store(dbFile ?? path.join(cfg.dataDir, 'peekaboo.db'), vault);
  const hub = new Hub(store, cfg);
  const songs = songFiles(cfg);
  const push = new Push(store, hub, cfg);
  const handle = createApp({
    store, hub, cfg, vault, tickets: new Tickets(), ai: new Ai(cfg, (u) => store.addAiCall(u)), songs, push,
    limits: {
      family: new RateLimiter(cfg.limits.family, 3600_000),
      invite: new RateLimiter(cfg.limits.invite, 600_000),
      api: new RateLimiter(cfg.limits.api, 60_000),
      auth: new RateLimiter(cfg.limits.auth, 600_000),
      ai: new RateLimiter(10, 60_000),
      upload: new RateLimiter(20, 600_000),
      push: new RateLimiter(5, 60_000),
    },
  });

  const server = http.createServer((req, res) => void handle(req, res));
  server.headersTimeout = 15_000;
  // A song upload (up to 15 MB) has to fit in this, also on a slow phone connection.
  server.requestTimeout = 120_000;
  hub.attach(server);
  await new Promise<void>((resolve) => server.listen(cfg.port, cfg.host, resolve));

  let secure: https.Server | undefined;
  if (cfg.devHttpsPort) {
    secure = https.createServer(await devCertificate(cfg), (req, res) => void handle(req, res));
    hub.attach(secure);
    await new Promise<void>((resolve) => secure!.listen(cfg.devHttpsPort!, cfg.host, resolve));
  }

  const purge = setInterval(() => {
    store.purgeExpired();
    // Songs of families that were deleted: remove their files too.
    for (const key of store.takeOrphanSongs()) songs.remove(key).catch(() => console.error('Could not remove a song file.'));
  }, 60_000);
  const lost = setInterval(() => void push.sweep().catch((e: Error) => console.error('Could not check the baby screens:', e.message)), 15_000);

  return {
    http: server, https: secure, store, hub, push,
    async close() {
      clearInterval(purge);
      clearInterval(lost);
      hub.close();
      await Promise.all([server, secure].filter(Boolean).map((s) => new Promise((r) => s!.close(r))));
      store.close();
    },
  };
}

/** Self-signed certificate for trying phones on the local network. Never used in production. */
async function devCertificate(cfg: Config): Promise<{ key: string; cert: string }> {
  const dir = path.join(cfg.dataDir, 'dev-cert');
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  if (fs.existsSync(keyFile) && fs.existsSync(certFile)) {
    return { key: fs.readFileSync(keyFile, 'utf8'), cert: fs.readFileSync(certFile, 'utf8') };
  }
  const { default: selfsigned } = await import('selfsigned');
  const pems = selfsigned.generate([{ name: 'commonName', value: 'peekaboo.local' }], { days: 365, keySize: 2048 });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(keyFile, pems.private, { mode: 0o600 });
  fs.writeFileSync(certFile, pems.cert);
  return { key: pems.private, cert: pems.cert };
}
