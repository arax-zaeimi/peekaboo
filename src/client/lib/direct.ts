// Car mode: two phones side by side connect straight to each other, with no server and no internet.
//
// There is no server to pass the call setup between them, so the phones show it to each other as
// QR codes: the car seat phone shows its code, the parent's phone scans it and shows a code back,
// and the car seat phone scans that. Each code holds what WebRTC needs to find and trust the
// other phone: its addresses on the shared Wi-Fi or hotspot, and the fingerprint of its
// encryption key. Video and sound are encrypted end to end (DTLS-SRTP) with those keys, and
// because the fingerprints travel by camera, nothing in between can step into the call.
//
// To keep the codes small and easy to scan, they set up only an encrypted data channel. Camera
// and microphone are added once that channel is open, with the new setup sent over it.
//
// Phones that connected before can skip the second code (see car-memory.ts): the car seat phone
// already knows the parent's phone, so it says in its code which phone it expects, and the
// parent's phone answers with the ICE username and password they agreed on last time.
import { b64u, unb64u } from '../../shared/crypto.js';
import { audioInputLevel } from './levels.js';
import type { Facing } from './camera.js';

const VERSION = '1';
const SEP = '~';
const MAX_CANDIDATES = 8;

export interface Packed {
  type: 'offer' | 'answer';
  mid: string;
  ufrag: string;
  pwd: string;
  /** Hash algorithm and the certificate fingerprint bytes. */
  alg: string;
  fp: Uint8Array;
  setup: 'actpass' | 'active' | 'passive';
  /** host:port, host may be IPv4, IPv6 or an mDNS name (….local). */
  candidates: string[];
  /** Car seat code only: the tag of the remembered parent's phone it will connect to without a code back. */
  expect?: string;
}

const SETUP = { actpass: 'c', active: 'a', passive: 'p' } as const;
const SETUP_BACK: Record<string, Packed['setup']> = { c: 'actpass', a: 'active', p: 'passive' };

/** Reads the parts of a data-channel SDP that the other phone needs. */
export function readSdp(type: 'offer' | 'answer', sdp: string): Packed {
  const line = (re: RegExp) => sdp.match(re)?.[1]?.trim();
  const ufrag = line(/^a=ice-ufrag:(\S+)/m);
  const pwd = line(/^a=ice-pwd:(\S+)/m);
  const fpm = sdp.match(/^a=fingerprint:(\S+) ([0-9A-Fa-f:]+)/m);
  const setup = line(/^a=setup:(\S+)/m) as Packed['setup'] | undefined;
  const mid = line(/^a=mid:(\S+)/m) ?? '0';
  if (!ufrag || !pwd || !fpm || !setup || !(setup in SETUP)) throw new Error('incomplete');
  const candidates: string[] = [];
  for (const m of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)) {
    const hp = `${m[1]}:${m[2]}`;
    if (!candidates.includes(hp)) candidates.push(hp);
  }
  // Phones list many IPv6 addresses; the Wi-Fi or hotspot address (IPv4) must not be cut off.
  const v6 = (c: string) => (c.match(/:/g)?.length ?? 0) > 1;
  candidates.sort((x, y) => Number(v6(x)) - Number(v6(y)));
  return {
    type, mid, ufrag, pwd, setup, candidates: candidates.slice(0, MAX_CANDIDATES),
    alg: fpm[1]!.toLowerCase(),
    fp: Uint8Array.from(fpm[2]!.split(':').map((h) => parseInt(h, 16))),
  };
}

/**
 * The short text inside a QR code. `~` never appears in any of the parts. The optional `r.<tag>`
 * part goes last: an older Peekaboo reads it as an address that doesn't parse, and skips it.
 */
export function pack(p: Packed): string {
  return [VERSION, p.type === 'offer' ? 'o' : 'a', p.mid, p.ufrag, p.pwd, p.alg, b64u(p.fp), SETUP[p.setup], ...p.candidates, ...(p.expect ? [`r.${p.expect}`] : [])].join(SEP);
}

export function unpack(text: string): Packed | null {
  const f = text.trim().split(SEP);
  if (f.length < 8 || f[0] !== VERSION || (f[1] !== 'o' && f[1] !== 'a')) return null;
  const [, t, mid, ufrag, pwd, alg, fp, setup, ...candidates] = f as [string, string, string, string, string, string, string, string, ...string[]];
  // ICE characters only (RFC 8839), so nothing odd can be written into the SDP.
  const ice = /^[A-Za-z0-9+/]{4,256}$/;
  if (!ice.test(ufrag) || !ice.test(pwd) || !/^[A-Za-z0-9_-]{1,32}$/.test(mid) || !/^sha-(1|256|384|512)$/.test(alg) || !SETUP_BACK[setup]) return null;
  let bytes: Uint8Array;
  try { bytes = unb64u(fp); } catch { return null; }
  if (bytes.length < 20 || bytes.length > 64) return null;
  const ok = candidates.filter((c) => /^(\[?[0-9A-Fa-f:.]+\]?|[0-9A-Za-z-]+\.local):\d{1,5}$/.test(c));
  const expect = candidates.find((c) => /^r\.[A-Za-z0-9_-]{6,32}$/.test(c))?.slice(2);
  return {
    type: t === 'o' ? 'offer' : 'answer', mid, ufrag, pwd, alg, fp: bytes, setup: SETUP_BACK[setup]!, candidates: ok.slice(0, MAX_CANDIDATES),
    ...(t === 'o' && expect ? { expect } : {}),
  };
}

/** Builds a complete data-channel SDP back from a code, in the form every browser accepts. */
export function writeSdp(p: Packed): string {
  const hex = [...p.fp].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
  const cands = p.candidates.map((c, i) => {
    const at = c.lastIndexOf(':');
    const host = c.slice(0, at).replace(/^\[|\]$/g, '');
    return `a=candidate:${i + 1} 1 udp ${2122260223 - i * 256} ${host} ${c.slice(at + 1)} typ host`;
  });
  return [
    'v=0',
    `o=- ${Date.now()} 2 IN IP4 127.0.0.1`,
    's=-',
    't=0 0',
    `a=group:BUNDLE ${p.mid}`,
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...cands,
    'a=end-of-candidates',
    `a=ice-ufrag:${p.ufrag}`,
    `a=ice-pwd:${p.pwd}`,
    `a=fingerprint:${p.alg} ${hex}`,
    `a=setup:${p.setup}`,
    `a=mid:${p.mid}`,
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n');
}

/** The car seat phone's code is a link, so a phone's own camera app can open it too. */
export function offerLink(code: string, origin?: string): string {
  return `${origin ?? location.origin}/car#${code}`;
}

/** Reads a car mode code from QR text: the link, or the bare code. */
export function codeFromCarQr(text: string, want: 'offer' | 'answer', origin?: string): string | null {
  let raw = text.trim();
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      if (u.origin !== (origin ?? location.origin) || u.pathname !== '/car') return null;
      raw = decodeURIComponent(u.hash.slice(1));
    } catch { return null; }
  }
  const p = unpack(raw);
  return p && p.type === want ? raw : null;
}

/** What the car seat phone reports every second. `camera`: only phones that can turn it off from afar say it. */
export interface SeatStatus {
  sound: number;
  battery: { level: number; charging: boolean } | null;
  facing: Facing;
  cameras: number;
  night: boolean;
  light: number;
  camera?: boolean;
}

// ---------- the connection ----------

export type LinkState = 'new' | 'connecting' | 'live' | 'lost';

export interface LinkEvents {
  state(s: LinkState): void;
  message(m: Record<string, unknown>): void;
  /** Video and sound from the other phone. */
  stream?(s: MediaStream): void;
}

/** How long the phones get to find each other after the first code is read, before it counts as lost. */
const GIVE_UP_MS = 120_000;

/** Waits until the phone has listed its own addresses (only local ones: there is no server to ask). */
function gathered(pc: RTCPeerConnection, ms = 3000): Promise<void> {
  return new Promise((done) => {
    if (pc.iceGatheringState === 'complete') { done(); return; }
    const timer = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') { clearTimeout(timer); done(); }
    });
  });
}

/**
 * One direct connection. The car seat phone is the `seat`: it makes the first code and later
 * adds its camera and microphone. The parent's phone answers, and talks back on the same line.
 */
export class DirectLink {
  readonly pc: RTCPeerConnection;
  private dc: RTCDataChannel | null = null;
  private remote = new MediaStream();
  private negotiating: Promise<void> = Promise.resolve();
  private lostTimer: ReturnType<typeof setTimeout> | undefined;
  private giveUpTimer: ReturnType<typeof setTimeout> | undefined;
  private wasLive = false;
  state: LinkState = 'new';

  /** `cert`: this phone's lasting certificate (car-memory.ts), so the other phone can remember it. */
  constructor(private role: 'seat' | 'parent', private ev: LinkEvents, cert?: RTCCertificate) {
    const pc = this.pc = new RTCPeerConnection({ iceServers: [], ...(cert ? { certificates: [cert] } : {}) });
    if (role === 'seat') this.bind(pc.createDataChannel('car', { ordered: true }));
    else pc.ondatachannel = (e) => this.bind(e.channel);
    pc.ontrack = (e) => {
      if (!this.remote.getTracks().includes(e.track)) this.remote.addTrack(e.track);
      this.ev.stream?.(this.remote);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      clearTimeout(this.lostTimer);
      if (s === 'connected') { if (this.dc?.readyState === 'open') this.set('live'); }
      else if (s === 'failed' || s === 'closed') this.drop();
      // A short drop often comes back by itself (a phone moving between rooms of the car).
      else if (s === 'disconnected') this.lostTimer = setTimeout(() => { if (pc.connectionState !== 'connected') this.drop(); }, 10_000);
    };
    if (role === 'seat') pc.onnegotiationneeded = () => { this.negotiating = this.negotiating.then(() => this.renegotiate()).catch(() => {}); };
  }

  private set(s: LinkState): void {
    if (this.state === s || this.state === 'lost') return;
    this.state = s;
    if (s === 'connecting') this.giveUpTimer = setTimeout(() => this.set('lost'), GIVE_UP_MS);
    if (s === 'live') { this.wasLive = true; clearTimeout(this.giveUpTimer); }
    this.ev.state(s);
  }

  /**
   * The line is gone. Before it was ever up that is not final: the parent's phone starts looking
   * the moment it shows its code, and fails if the car seat phone takes a while to scan it. Then
   * it connects by itself once that phone starts looking too (the give-up timer ends a wait for good).
   */
  private drop(): void {
    if (this.wasLive) this.set('lost');
  }

  private bind(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.onopen = () => this.set('live'); // the channel opens only once the encrypted link is up
    dc.onclose = () => this.drop();
    dc.onmessage = (e) => {
      let m: Record<string, unknown>;
      try { m = JSON.parse(String(e.data)) as Record<string, unknown>; } catch { return; }
      if (m?.type === 'sdp') { this.negotiating = this.negotiating.then(() => this.onSdp(m)).catch(() => {}); return; }
      this.ev.message(m);
    };
  }

  /**
   * Car seat phone: the first code. With `parent`, a phone it remembers: the code says so, and
   * this phone takes that phone's answer from memory, so the parent's phone only has to scan.
   */
  async offer(parent?: Remembered): Promise<string> {
    await this.pc.setLocalDescription(await this.pc.createOffer());
    const p = await this.localAddresses('offer');
    if (!parent) return pack(p);
    // No addresses: the parent's phone reaches out to this one, and is let in by its key alone.
    const answer: Packed = { type: 'answer', mid: p.mid, ufrag: parent.ufrag, pwd: parent.pwd, alg: parent.alg, fp: unb64u(parent.fp), setup: 'active', candidates: [] };
    await this.pc.setRemoteDescription({ type: 'answer', sdp: writeSdp(answer) });
    this.set('connecting');
    return pack({ ...p, expect: parent.tag });
  }

  /**
   * Parent's phone: reads the car seat phone's code and makes the code to show back. With `creds`
   * (a car seat phone that remembers this one), it answers with the agreed ICE username and
   * password instead, and there is nothing to show back. Throws QuickRefusedError if the browser
   * won't use them.
   */
  async answer(code: string, creds?: { ufrag: string; pwd: string }): Promise<string> {
    const offer = unpack(code);
    if (offer?.type !== 'offer') throw new Error('not-a-car-code');
    this.set('connecting');
    await this.pc.setRemoteDescription({ type: 'offer', sdp: writeSdp(offer) });
    const made = await this.pc.createAnswer();
    if (creds) {
      const sdp = (made.sdp ?? '').replace(/^a=ice-ufrag:.*$/gm, `a=ice-ufrag:${creds.ufrag}`).replace(/^a=ice-pwd:.*$/gm, `a=ice-pwd:${creds.pwd}`);
      try { await this.pc.setLocalDescription({ type: 'answer', sdp }); } catch { throw new QuickRefusedError(); }
      return '';
    }
    await this.pc.setLocalDescription(made);
    const p = await this.localAddresses('answer');
    return pack({ ...p, mid: offer.mid });
  }

  /** This phone's own description once it has listed its addresses. Throws NoNetworkError if it has none. */
  private async localAddresses(type: 'offer' | 'answer'): Promise<Packed> {
    await gathered(this.pc);
    let p = readSdp(type, this.pc.localDescription!.sdp);
    // A phone that only just joined the Wi-Fi can be slow: that is not "no network" yet.
    if (!p.candidates.length && this.pc.iceGatheringState !== 'complete') {
      await gathered(this.pc, 5000);
      p = readSdp(type, this.pc.localDescription!.sdp);
    }
    if (!p.candidates.length) throw new NoNetworkError();
    return p;
  }

  /** Car seat phone: reads the parent's code. The phones then find each other by themselves. */
  async accept(code: string): Promise<void> {
    const answer = unpack(code);
    if (answer?.type !== 'answer') throw new Error('not-a-car-code');
    this.set('connecting');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: writeSdp(answer) });
  }

  // Camera and microphone are added over the open data channel (only the car seat phone offers).
  private async renegotiate(): Promise<void> {
    if (this.dc?.readyState !== 'open' || this.pc.signalingState !== 'stable') return;
    await this.pc.setLocalDescription(await this.pc.createOffer());
    this.dc.send(JSON.stringify({ type: 'sdp', sdp: this.pc.localDescription!.toJSON() }));
  }

  private async onSdp(m: Record<string, unknown>): Promise<void> {
    const d = m.sdp as RTCSessionDescriptionInit | undefined;
    if (!d || (d.type !== 'offer' && d.type !== 'answer') || typeof d.sdp !== 'string') return;
    if (this.role === 'parent' && d.type === 'offer') {
      await this.pc.setRemoteDescription(d);
      // The parent can talk back: open the sound line both ways (the microphone comes later, on Talk).
      for (const t of this.pc.getTransceivers()) if (t.receiver.track.kind === 'audio') t.direction = 'sendrecv';
      await this.pc.setLocalDescription(await this.pc.createAnswer());
      this.send({ type: 'sdp', sdp: this.pc.localDescription!.toJSON() });
    } else if (this.role === 'seat' && d.type === 'answer' && this.pc.signalingState === 'have-local-offer') {
      await this.pc.setRemoteDescription(d);
    }
  }

  /** Car seat phone: starts sending a camera or microphone track. */
  addTrack(track: MediaStreamTrack, stream: MediaStream): RTCRtpSender {
    return this.pc.addTrack(track, stream);
  }

  /** Parent's phone: the sender for its voice, once the car seat phone has added sound. */
  audioSender(): RTCRtpSender | null {
    return this.pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio' && t.currentDirection === 'sendrecv')?.sender ?? null;
  }

  /** Car seat phone: how loud its own microphone is now, 0 to 100 (null until the link is up). */
  soundLevel(): Promise<number | null> {
    return audioInputLevel(this.pc);
  }

  send(m: Record<string, unknown>): boolean {
    if (this.dc?.readyState !== 'open') return false;
    this.dc.send(JSON.stringify(m));
    return true;
  }

  close(): void {
    clearTimeout(this.lostTimer);
    clearTimeout(this.giveUpTimer);
    this.state = 'lost';
    this.dc?.close();
    this.pc.close();
  }
}

/** What a car seat phone needs about the parent's phone it remembers (see car-memory.ts). */
export interface Remembered { alg: string; fp: string; ufrag: string; pwd: string; tag: string }

/** The other phone's certificate fingerprint as the connection sees it, base64url (to remember it). */
export function remoteFingerprint(pc: RTCPeerConnection): { alg: string; fp: string } | null {
  const m = pc.remoteDescription?.sdp.match(/^a=fingerprint:(\S+) ([0-9A-Fa-f:]+)/m);
  return m ? { alg: m[1]!.toLowerCase(), fp: b64u(Uint8Array.from(m[2]!.split(':').map((h) => parseInt(h, 16)))) } : null;
}

/** This browser wouldn't answer with the remembered ICE username and password. */
export class QuickRefusedError extends Error {
  constructor() { super('quick-refused'); }
}

/** The phone has no Wi-Fi or hotspot address, so there is nothing to connect over. */
export class NoNetworkError extends Error {
  constructor() { super('no-network'); }
}

/**
 * A phone that has only just started can list no addresses for a moment, even on Wi-Fi. Tries a
 * few times (each with a new connection) before it is called "no network".
 */
export async function whileNoNetwork<T>(attempt: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await attempt(); } catch (e) {
      if (!(e instanceof NoNetworkError) || i >= tries) throw e;
      await new Promise((again) => setTimeout(again, 1500));
    }
  }
}
