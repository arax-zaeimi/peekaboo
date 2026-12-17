// Phase 0 checks: can the shared crypto and WebRTC run on a phone, and agree with Node and browsers?
import * as SecureStore from 'expo-secure-store';
import { b64u, inviteKeys, mac, macVerify, sign, verify, fingerprint } from '../../src/shared/crypto';
import { vectors } from './vectors';

export interface Check { name: string; run: () => Promise<string | void> }

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const expect = (ok: boolean, why: string) => { if (!ok) throw new Error(why); };

export const checks: Check[] = [
  {
    name: 'crypto.subtle exists',
    run: async () => { expect(!!globalThis.crypto?.subtle, 'globalThis.crypto.subtle is missing'); },
  },
  {
    name: 'phone verifies a signature made by Node',
    run: async () => { expect(await verify(vectors.pub, vectors.data, vectors.sig), 'signature rejected'); },
  },
  {
    name: 'phone rejects a changed message',
    run: async () => { expect(!(await verify(vectors.pub, { ...vectors.data, n: 8 }, vectors.sig)), 'accepted a changed message'); },
  },
  {
    name: 'invite code: same lookup id and MAC as Node',
    run: async () => {
      const k = await inviteKeys(vectors.code);
      expect(k.lookupId === vectors.lookupId, `lookup id ${k.lookupId}`);
      expect(await macVerify(k.macKey, vectors.data, vectors.tag), 'Node MAC rejected');
      expect((await mac(k.macKey, vectors.data)) === vectors.tag, 'MAC differs from Node');
    },
  },
  {
    name: 'device key: store in SecureStore, reload as non-extractable, sign',
    run: async () => {
      const kp = await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify']) as CryptoKeyPair;
      const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
      const pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
      await SecureStore.setItemAsync('spike-device-key', JSON.stringify(jwk));
      const stored = await SecureStore.getItemAsync('spike-device-key');
      expect(!!stored, 'nothing came back from SecureStore');
      const priv = await crypto.subtle.importKey('jwk', JSON.parse(stored!), ECDSA, false, ['sign']);
      let exportable = true;
      try { await crypto.subtle.exportKey('jwk', priv); } catch { exportable = false; }
      expect(!exportable, 'reloaded key can still be exported');
      const data = { t: 'spike/v1', from: 'phone' };
      const sig = await sign(priv, data);
      expect(await verify(pub, data, sig), 'own signature rejected');
      await SecureStore.deleteItemAsync('spike-device-key');
      // Paste this into scripts/check-phone-sig.mts to prove Node accepts what the phone signs.
      return JSON.stringify({ pub, sig, data, id: await fingerprint(pub) });
    },
  },
  {
    name: 'WebRTC: offer with a DTLS fingerprint, camera API present',
    run: async () => {
      const pc = new RTCPeerConnection({ iceServers: [] });
      pc.addTransceiver('video', { direction: 'recvonly' });
      const offer = await pc.createOffer({});
      pc.close();
      expect(/a=fingerprint:/.test(offer.sdp ?? ''), 'no fingerprint in the offer');
      expect(typeof navigator.mediaDevices?.getUserMedia === 'function', 'getUserMedia missing');
    },
  },
];
