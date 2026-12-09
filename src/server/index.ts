import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { createApp } from './app.js';
import { loadConfig, type Config } from './config.js';
import { Store } from './db.js';
import { Hub } from './hub.js';

export interface Running { http: http.Server; https?: https.Server; store: Store; hub: Hub; close(): Promise<void> }

export async function startServer(overrides: Partial<Config> = {}, dbFile?: string): Promise<Running> {
  const cfg = loadConfig(overrides);
  if (!dbFile) fs.mkdirSync(cfg.dataDir, { recursive: true });
  const store = new Store(dbFile ?? path.join(cfg.dataDir, 'peekaboo.db'));
  const hub = new Hub(store, cfg);
  const handle = createApp(store, hub, cfg);

  const server = http.createServer((req, res) => void handle(req, res));
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  hub.attach(server);
  await new Promise<void>((resolve) => server.listen(cfg.port, cfg.host, resolve));

  let secure: https.Server | undefined;
  if (cfg.devHttpsPort) {
    secure = https.createServer(await devCertificate(cfg), (req, res) => void handle(req, res));
    hub.attach(secure);
    await new Promise<void>((resolve) => secure!.listen(cfg.devHttpsPort!, cfg.host, resolve));
  }

  const purge = setInterval(() => store.purgeExpired(), 60_000);

  return {
    http: server, https: secure, store, hub,
    async close() {
      clearInterval(purge);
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
