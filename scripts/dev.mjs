// Development: rebuilds the browser bundle on change and restarts the server on change.
// Also serves self-signed HTTPS on port 8443 so phones on your Wi-Fi can use their cameras.
import { spawn } from 'node:child_process';

const env = { ...process.env, DEV_HTTPS_PORT: process.env.DEV_HTTPS_PORT ?? '8443' };
const run = (args) => spawn(process.execPath, args, { stdio: 'inherit', env });

const procs = [
  run(['scripts/build.mjs', '--watch']),
  run(['--disable-warning=ExperimentalWarning', '--import', 'tsx', '--watch', 'src/server/main.ts']),
];
const stop = () => { procs.forEach((p) => p.kill()); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
