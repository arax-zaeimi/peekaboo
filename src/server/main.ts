import os from 'node:os';
import { loadConfig } from './config.js';
import { startServer } from './index.js';

const running = await startServer();
const cfg = loadConfig();
console.log(`Peekaboo listening on http://localhost:${cfg.port}`);
if (cfg.devHttpsPort) {
  const ips = Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a!.address);
  for (const ip of ips) console.log(`  Phones on your Wi-Fi: https://${ip}:${cfg.devHttpsPort}  (self-signed: accept the warning once)`);
}
if (cfg.production && !cfg.turnUrls.length) console.warn('Warning: no TURN server configured. Devices on different networks may not connect.');
const stop = () => { void running.close().then(() => process.exit(0)); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
