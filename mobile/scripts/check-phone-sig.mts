// Proves Node accepts a signature the phone made. Paste the phone's JSON as the argument:
//   npx tsx mobile/scripts/check-phone-sig.mts '{"pub":"...","sig":"...","data":{...},"id":"..."}'
import { fingerprint, verify } from '../../src/shared/crypto.ts';

const { pub, sig, data, id } = JSON.parse(process.argv[2] ?? '');
console.log('signature valid:', await verify(pub, data, sig));
console.log('device id matches:', (await fingerprint(pub)) === id);
