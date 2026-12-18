import { afterEach, describe, expect, it, vi } from 'vitest';
import { fpFromHex, fpTag, newCredentials } from '../src/client/lib/car-memory.js';
import { codeFromCarQr, DirectLink, NoNetworkError, pack, readSdp, unpack, whileNoNetwork, writeSdp } from '../src/client/lib/direct.js';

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

  it('keeps the Wi-Fi address even when a phone lists many IPv6 addresses first', () => {
    const v6 = Array.from({ length: 10 }, (_, i) => `a=candidate:${i} 1 udp 2122194687 2001:db8::${i + 1} ${50000 + i} typ host`);
    const v4 = 'a=candidate:99 1 udp 2122260223 192.168.43.1 50100 typ host';
    const sdp = CHROME_OFFER.replace(/^a=candidate:.*\r\n/gm, '').replace('a=ice-ufrag', [...v6, v4].join('\r\n') + '\r\na=ice-ufrag');
    const p = readSdp('offer', sdp);
    expect(p.candidates[0]).toBe('192.168.43.1:50100');
    expect(p.candidates).toHaveLength(8);
  });

  it('tries again while a phone lists no addresses, then gives up', async () => {
    vi.useFakeTimers();
    try {
      let n = 0;
      const ok = whileNoNetwork(async () => { if (++n < 3) throw new NoNetworkError(); return 'code'; });
      await vi.advanceTimersByTimeAsync(3100);
      await expect(ok).resolves.toBe('code');
      const never = expect(whileNoNetwork(async () => { throw new NoNetworkError(); })).rejects.toBeInstanceOf(NoNetworkError);
      await vi.advanceTimersByTimeAsync(3100);
      await never;
      await expect(whileNoNetwork(async () => { throw new Error('other'); })).rejects.toThrow('other'); // other errors are not retried
    } finally { vi.useRealTimers(); }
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

  it('says in a car seat code which remembered phone it expects, and older phones ignore it', () => {
    const p = readSdp('offer', CHROME_OFFER);
    const code = pack({ ...p, expect: 'AbC_d-1234' });
    expect(code.endsWith('~r.AbC_d-1234')).toBe(true);
    const back = unpack(code)!;
    expect(back.expect).toBe('AbC_d-1234');
    expect(back.candidates).toEqual(p.candidates); // not taken for an address
    expect(unpack(pack(p))!.expect).toBeUndefined();
    // An answer never carries one, and odd tags are ignored.
    expect(unpack(pack({ ...readSdp('answer', FIREFOX_ANSWER), expect: 'AbC_d-1234' }))!.expect).toBeUndefined();
    expect(unpack(code.replace('r.AbC_d-1234', 'r.x\r\na=evil'))!.expect).toBeUndefined();
    // And the SDP made from it is exactly the one made without it.
    expect(writeSdp(back).replace(/^o=.*$/m, '')).toBe(writeSdp(unpack(pack(p))!).replace(/^o=.*$/m, ''));
  });
});

describe('remembered phones', () => {
  it('makes ICE credentials browsers accept, different every time', () => {
    const a = newCredentials(), b = newCredentials();
    expect(a.ufrag).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(a.pwd).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(a.ufrag).not.toBe(b.ufrag);
    expect(a.pwd).not.toBe(b.pwd);
  });

  it('keeps fingerprints in the same form the codes use', () => {
    const p = readSdp('offer', CHROME_OFFER);
    const fp = fpFromHex(FP);
    expect(unpack(pack(p))!.fp).toEqual(p.fp);
    expect(pack(p).split('~')[6]).toBe(fp);
    expect(fpTag(fp)).toBe(fp.slice(0, 10));
  });
});

describe('the line between the phones', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  // Just enough of a browser connection to drive the states by hand.
  class FakeChannel { readyState = 'connecting'; onopen: (() => void) | null = null; onclose: (() => void) | null = null; onmessage = null; close() {} }
  class FakePc {
    connectionState = 'new';
    onconnectionstatechange: (() => void) | null = null;
    channel = new FakeChannel();
    createDataChannel() { return this.channel; }
    close() {}
    go(s: string) { this.connectionState = s; this.onconnectionstatechange?.(); }
  }
  const setup = () => {
    vi.stubGlobal('RTCPeerConnection', FakePc);
    vi.stubGlobal('MediaStream', class { getTracks() { return []; } addTrack() {} });
    const states: string[] = [];
    const link = new DirectLink('seat', { state: (s) => states.push(s), message: () => {} });
    (link as unknown as { set(s: string): void }).set('connecting'); // what reading the other phone's code does
    const pc = link.pc as unknown as FakePc;
    return { link, pc, states };
  };

  it('does not give up when the other phone is slow to scan', () => {
    vi.useFakeTimers();
    const { pc, states } = setup();
    pc.go('failed'); // it started looking before the other phone did
    vi.advanceTimersByTime(30_000);
    expect(states).toEqual(['connecting']);
    pc.channel.readyState = 'open';
    pc.channel.onopen?.();
    expect(states).toEqual(['connecting', 'live']);
  });

  it('loses the link when it drops after it was up', () => {
    vi.useFakeTimers();
    const { pc, states } = setup();
    pc.channel.onopen?.();
    pc.go('disconnected'); // may come back by itself
    vi.advanceTimersByTime(9_000);
    expect(states).toEqual(['connecting', 'live']);
    vi.advanceTimersByTime(2_000);
    expect(states).toEqual(['connecting', 'live', 'lost']);
  });

  it('gives up for good when the phones never find each other', () => {
    vi.useFakeTimers();
    const { link, states } = setup();
    vi.advanceTimersByTime(119_000);
    expect(states).toEqual(['connecting']);
    vi.advanceTimersByTime(2_000);
    expect(states).toEqual(['connecting', 'lost']);
    expect(link.state).toBe('lost');
  });
});
