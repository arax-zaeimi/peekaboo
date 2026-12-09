import { describe, expect, it } from 'vitest';
import {
  canonical, fingerprint, formatCode, generateDeviceKey, inviteKeys, mac, macVerify,
  newInviteCode, normalizeCode, sign, statements, verify,
} from '../src/shared/crypto.js';

describe('invite codes', () => {
  it('are 12 unambiguous characters and survive typing mistakes', () => {
    const code = newInviteCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{12}$/);
    expect(normalizeCode(formatCode(code).toLowerCase())).toBe(code);
    expect(normalizeCode('o1lI-0000-ABCD')).toBe('0111' + '0000ABCD');
    expect(normalizeCode('too short')).toBeNull();
  });

  it('derive the same lookup id and MAC key on both devices', async () => {
    const code = newInviteCode();
    const a = await inviteKeys(code);
    const b = await inviteKeys(code);
    expect(a.lookupId).toBe(b.lookupId);
    expect(a.lookupId).toHaveLength(22);
    const tag = await mac(a.macKey, { hello: 1 });
    expect(await macVerify(b.macKey, { hello: 1 }, tag)).toBe(true);
    expect(await macVerify(b.macKey, { hello: 2 }, tag)).toBe(false);
    const other = await inviteKeys(newInviteCode());
    expect(await macVerify(other.macKey, { hello: 1 }, tag)).toBe(false);
  });
});

describe('device keys', () => {
  it('id is the fingerprint of the public key', async () => {
    const k = await generateDeviceKey();
    expect(k.id).toBe(await fingerprint(k.pub));
    expect(k.pub).toHaveLength(87);
  });

  it('signatures verify only for the signed statement and key', async () => {
    const k = await generateDeviceKey();
    const other = await generateDeviceKey();
    const st = statements.sdp(k.id, other.id, 'session1', 'offer', 'v=0', 1);
    const sig = await sign(k.privateKey, st);
    expect(await verify(k.pub, st, sig)).toBe(true);
    expect(await verify(other.pub, st, sig)).toBe(false);
    expect(await verify(k.pub, { ...st, sdp: 'v=1' }, sig)).toBe(false);
    expect(await verify(k.pub, st, 'garbage')).toBe(false);
  });

  it('private keys cannot be exported', async () => {
    const k = await generateDeviceKey();
    await expect(crypto.subtle.exportKey('pkcs8', k.privateKey)).rejects.toThrow();
  });
});

describe('canonical JSON', () => {
  it('is independent of key order', () => {
    expect(canonical({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe(canonical({ a: [2, { c: 4, d: 3 }], b: 1 }));
    expect(canonical({ a: undefined, b: null })).toBe('{"b":null}');
  });
});
