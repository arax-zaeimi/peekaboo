import { describe, expect, it } from 'vitest';
import { codeFromCarQr, pack, readSdp, unpack, writeSdp } from '../src/client/lib/direct.js';

const FP = Array.from({ length: 32 }, (_, i) => ((i * 37 + 11) & 255).toString(16).padStart(2, '0').toUpperCase()).join(':');

// What Chrome makes for a data channel only offer, after gathering on a phone hotspot.
const CHROME_OFFER = [
  'v=0',
  'o=- 6006785936312095634 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'a=extmap-allow-mixed',
  'a=msid-semantic: WMS',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=candidate:2999745851 1 udp 2122260223 172.20.10.2 54321 typ host generation 0 network-id 1 network-cost 10',
  'a=candidate:1234 1 udp 2122194687 fe80::1c2d:3e4f 54322 typ host generation 0',
  'a=candidate:4233069003 1 tcp 1518280447 172.20.10.2 9 typ host tcptype active generation 0',
  'a=candidate:999 2 udp 2122260222 172.20.10.2 54323 typ host',
  'a=candidate:842163049 1 udp 1686052607 203.0.113.9 54321 typ srflx raddr 172.20.10.2 rport 54321',
  'a=ice-ufrag:Xq3B',
  'a=ice-pwd:k1nT0H3b7Z7V5d2n8zq9A+/c',
  'a=ice-options:trickle',
  `a=fingerprint:sha-256 ${FP}`,
  'a=setup:actpass',
  'a=mid:0',
  'a=sctp-port:5000',
  'a=max-message-size:262144',
  '',
].join('\r\n');

// Firefox: upper-case UDP, an mDNS name for the address, attributes in another order.
const FIREFOX_ANSWER = [
  'v=0',
  'o=mozilla...THIS_IS_SDPARTA-99.0 1234567890 0 IN IP4 0.0.0.0',
  's=-',
  't=0 0',
  `a=fingerprint:sha-256 ${FP}`,
  'a=group:BUNDLE 0',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=candidate:0 1 UDP 2122252543 b5a4a2f6-1c3d-4e5f-8a9b-0c1d2e3f4a5b.local 61234 typ host',
  'a=sendrecv',
  'a=end-of-candidates',
  'a=ice-pwd:4d2f1e0a9b8c7d6e5f4a3b2c1d0e9f8a',
  'a=ice-ufrag:a1b2c3d4',
  'a=mid:0',
  'a=setup:active',
  'a=sctp-port:5000',
  'a=max-message-size:1073741823',
  '',
].join('\r\n');

describe('car mode codes', () => {
  it('reads what the other phone needs from a Chrome offer', () => {
    const p = readSdp('offer', CHROME_OFFER);
    expect(p.ufrag).toBe('Xq3B');
    expect(p.pwd).toBe('k1nT0H3b7Z7V5d2n8zq9A+/c');
    expect(p.setup).toBe('actpass');
    expect(p.mid).toBe('0');
    expect(p.alg).toBe('sha-256');
    expect(p.fp).toHaveLength(32);
    // Only UDP host addresses for the first component: TCP, RTCP and internet addresses can't help offline.
    expect(p.candidates).toEqual(['172.20.10.2:54321', 'fe80::1c2d:3e4f:54322']);
  });

  it('reads a Firefox answer with an mDNS address', () => {
    const p = readSdp('answer', FIREFOX_ANSWER);
    expect(p.setup).toBe('active');
    expect(p.candidates).toEqual(['b5a4a2f6-1c3d-4e5f-8a9b-0c1d2e3f4a5b.local:61234']);
  });

  it('packs into a short code and back without loss', () => {
    for (const [type, sdp] of [['offer', CHROME_OFFER], ['answer', FIREFOX_ANSWER]] as const) {
      const p = readSdp(type, sdp);
      const code = pack(p);
      expect(code.length).toBeLessThan(200); // a small QR code that any phone reads at a glance
      expect(code).not.toMatch(/[\s#?&%]/); // fits in a link's #fragment as is
      expect(unpack(code)).toEqual(p);
    }
  });

  it('writes an SDP that says the same thing', () => {
    const p = readSdp('offer', CHROME_OFFER);
    const sdp = writeSdp(p);
    expect(sdp).toContain('m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n');
    expect(sdp).toContain(`a=fingerprint:sha-256 ${FP}\r\n`);
    expect(sdp).toContain('a=candidate:2 1 udp 2122259967 fe80::1c2d:3e4f 54322 typ host\r\n');
    expect(sdp.endsWith('\r\n')).toBe(true);
    expect(readSdp('offer', sdp)).toEqual(p);
  });

  it('keeps the offer’s media id in the answer it rebuilds', () => {
    const p = { ...readSdp('answer', FIREFOX_ANSWER), mid: 'data' };
    const sdp = writeSdp(unpack(pack(p))!);
    expect(sdp).toContain('a=group:BUNDLE data\r\n');
    expect(sdp).toContain('a=mid:data\r\n');
  });

  it('refuses codes that would write anything else into the SDP', () => {
    const good = pack(readSdp('offer', CHROME_OFFER)).split('~');
    const bad = (i: number, v: string) => { const f = [...good]; f[i] = v; return f.join('~'); };
    expect(unpack(bad(3, 'Xq3B\r\na=evil'))).toBeNull(); // ufrag
    expect(unpack(bad(4, 'short'))).not.toBeNull();
    expect(unpack(bad(4, 'has space in it'))).toBeNull(); // pwd
    expect(unpack(bad(5, 'md5'))).toBeNull(); // hash algorithm
    expect(unpack(bad(6, 'AAAA'))).toBeNull(); // fingerprint too short
    expect(unpack(bad(7, 'x'))).toBeNull(); // setup
    expect(unpack(bad(0, '2'))).toBeNull(); // unknown version
    expect(unpack('hello')).toBeNull();
    // A bad address is dropped; the good ones stay.
    expect(unpack([...good, '1.2.3.4:5\r\na=x', 'evil.com:80'].join('~'))!.candidates).toEqual(['172.20.10.2:54321', 'fe80::1c2d:3e4f:54322']);
  });

  it('tells an offer from an answer', () => {
    const offer = pack(readSdp('offer', CHROME_OFFER));
    const answer = pack(readSdp('answer', FIREFOX_ANSWER));
    expect(codeFromCarQr(offer, 'offer')).toBe(offer);
    expect(codeFromCarQr(offer, 'answer')).toBeNull();
    expect(codeFromCarQr(answer, 'answer')).toBe(answer);
    expect(codeFromCarQr('ABCD-EFGH', 'offer')).toBeNull();
  });
});
