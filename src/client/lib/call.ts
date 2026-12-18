// WebRTC calls between a parent device and a baby screen.
//
// Media and the control channel are encrypted end to end by WebRTC (DTLS-SRTP).
// The DTLS fingerprints are inside the SDP offer/answer, and every offer and
// answer is signed with the sending device's private key and checked against
// its pinned public key. A relay or server in the middle therefore cannot
// read, alter or redirect the call.
import { b64u, randomId, sign, statements, unb64u, verify, type DeviceKey } from '../../shared/crypto.js';
import { guestMaySend, type BabyCommand, type BabyMessage, type BabyStatus, type GuestPermission, type PhotoChunk, type Role, type SignalData } from '../../shared/protocol.js';
import { soundPercent } from './levels.js';
import { platform } from './platform.js';
import type { Signaling } from './signaling.js';
import { openWithSpeaker } from './speaker.js';

/**
 * `until`: for a guest, when its parent-signed permission ends (checked here, not just by the server).
 * `allow`: for a guest, what that same signature lets it do besides watching.
 */
export interface Peer { id: string; pub: string; role: Role; until?: number; allow?: GuestPermission[] }

/** May this peer watch a baby screen right now? Parents always; guests until their signed end time. */
export function mayWatch(p: Peer | undefined, now = Date.now()): p is Peer {
  return !!p && (p.role === 'parent' || (p.role === 'guest' && (p.until ?? 0) > now));
}

type Sdp = Extract<SignalData, { k: 'offer' | 'answer' }>;
const MAX_CLOCK_SKEW = 10 * 60_000;

async function signedSdp(me: DeviceKey, to: string, session: string, desc: RTCSessionDescriptionInit): Promise<Sdp> {
  const ts = Date.now();
  const k = desc.type as 'offer' | 'answer';
  const sdp = desc.sdp ?? '';
  return { k, session, sdp, ts, sig: await sign(me.privateKey, statements.sdp(me.id, to, session, k, sdp, ts)) };
}

async function checkSdp(from: Peer, me: DeviceKey, d: Sdp): Promise<boolean> {
  if (Math.abs(Date.now() - d.ts) > MAX_CLOCK_SKEW) return false;
  return verify(from.pub, statements.sdp(from.id, me.id, d.session, d.k, d.sdp, d.ts), d.sig);
}

// ======================= parent side =======================
export type CallState = 'connecting' | 'live' | 'reconnecting' | 'not-started' | 'stopped' | 'offline' | 'security';

export interface ParentCallEvents {
  state(s: CallState): void;
  stream(s: MediaStream): void;
  /** What the baby screen is showing right now (its scene canvas), as low-rate video. */
  screen?(s: MediaStream): void;
  status(s: BabyStatus): void;
}

export class ParentCall {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private vSender: RTCRtpSender | null = null;
  private aSender: RTCRtpSender | null = null;
  private session = '';
  private remoteReady = false;
  private iceQueue: RTCIceCandidateInit[] = [];
  private chain: Promise<void> = Promise.resolve();
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private answerTimer: ReturnType<typeof setTimeout> | undefined;
  private off: () => void;
  private stopHiding: () => void;
  private mic: MediaStream | null = null;
  private cam: MediaStream | null = null;
  private talking = false;
  private closed = false;
  private photos = new Map<string, { parts: (Uint8Array | undefined)[]; done: (b: Uint8Array) => void }>();
  showing = false;
  state: CallState = 'connecting';

  constructor(private me: DeviceKey, private baby: Peer, private sig: Signaling, private ice: () => Promise<RTCConfiguration>, private ev: ParentCallEvents) {
    this.off = sig.on((m) => {
      if (m.t === 'signal' && m.from === baby.id) {
        this.chain = this.chain.then(() => this.onSignal(m.data)).catch((e) => console.warn('signal', e));
      }
    });
    this.stopHiding = platform().onHide(() => this.hangup());
  }

  private setState(s: CallState): void { this.state = s; this.ev.state(s); }

  async start(): Promise<void> {
    if (this.closed) return;
    clearTimeout(this.retryTimer);
    clearTimeout(this.answerTimer);
    this.teardown();
    const session = (this.session = randomId(12));
    this.remoteReady = false;
    this.iceQueue = [];
    const ice = await this.ice();
    if (this.closed || this.session !== session) return; // hung up, or a newer start() took over
    const pc = (this.pc = new RTCPeerConnection(ice));
    // Every await below may return after a hang-up or a newer start(): stop if this call is no longer current.
    const stale = () => this.closed || this.pc !== pc || pc.signalingState === 'closed';
    this.vSender = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
    this.aSender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    // A third media line, receive only: the baby screen's own picture. Older baby screens leave it unused.
    const screenTx = pc.addTransceiver('video', { direction: 'recvonly' });
    try {
      await this.vSender.replaceTrack(this.cam?.getVideoTracks()[0] ?? null);
      await this.aSender.replaceTrack(this.mic?.getAudioTracks()[0] ?? null);
    } catch (e) {
      if (stale()) return; // closed while we were waiting
      throw e;
    }
    if (stale()) return;

    const dc = (this.dc = pc.createDataChannel('control', { ordered: true }));
    dc.onmessage = (e) => {
      try {
        const m = JSON.parse(String(e.data)) as BabyMessage;
        if (m?.type === 'status') this.ev.status(m);
        else if (m?.type === 'photo') this.onPhotoChunk(m);
      } catch { /* ignore */ }
    };
    dc.onopen = () => {
      if (this.showing) this.send({ type: 'show-parent', on: true });
      if (this.talking) this.send({ type: 'talk', on: true });
    };

    const remote = new MediaStream();
    pc.ontrack = (e) => {
      if (e.transceiver === screenTx) { this.ev.screen?.(new MediaStream([e.track])); return; }
      remote.addTrack(e.track);
      this.ev.stream(remote);
    };
    pc.onicecandidate = (e) => {
      if (e.candidate && this.session === session) this.sig.send(this.baby.id, { k: 'ice', session, c: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      const s = pc.connectionState;
      if (s === 'connected') { clearTimeout(this.retryTimer); this.setState('live'); }
      else if (s === 'failed') { this.setState('reconnecting'); this.retry(1000); }
      else if (s === 'disconnected') {
        this.setState('reconnecting');
        this.retryTimer = setTimeout(() => { if (pc.connectionState !== 'connected') void this.start(); }, 5000);
      }
    };

    if (this.state !== 'reconnecting') this.setState('connecting');
    const offer = await pc.createOffer();
    if (stale()) return;
    await pc.setLocalDescription(offer);
    const signed = await signedSdp(this.me, this.baby.id, session, pc.localDescription!.toJSON());
    if (stale()) return;
    this.sig.send(this.baby.id, signed);
    this.answerTimer = setTimeout(() => {
      if (!this.remoteReady && this.session === session) { this.setState('offline'); this.retry(5000); }
    }, 12_000);
  }

  /** Called when the baby screen comes online, to connect without waiting for the retry timer. */
  kick(): void {
    if (this.state !== 'live' && this.state !== 'security') void this.start();
  }

  private retry(ms: number): void {
    if (this.closed) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.start(), ms);
  }

  private async onSignal(d: SignalData): Promise<void> {
    const pc = this.pc;
    if (!pc || d.session !== this.session) return;
    switch (d.k) {
      case 'answer':
        if (this.remoteReady) return;
        if (!(await checkSdp(this.baby, this.me, d))) { this.setState('security'); this.teardown(); return; }
        await pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
        this.remoteReady = true;
        clearTimeout(this.answerTimer);
        for (const c of this.iceQueue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        break;
      case 'ice':
        if (this.remoteReady) await pc.addIceCandidate(d.c).catch(() => {});
        else this.iceQueue.push(d.c);
        break;
      case 'busy':
        clearTimeout(this.answerTimer);
        if (d.reason === 'stopped') { this.setState('stopped'); this.teardown(); break; } // no retry: a parent turned the camera off
        this.setState('not-started');
        this.retry(4000);
        break;
      case 'hangup':
        this.setState('offline');
        this.retry(3000);
        break;
    }
  }

  send(cmd: BabyCommand): boolean {
    if (this.dc?.readyState !== 'open') return false;
    this.dc.send(JSON.stringify(cmd));
    return true;
  }

  /**
   * Asks the baby screen for a full-quality photo (JPEG bytes) from its own camera. It arrives
   * over the encrypted data channel only. Resolves null if it doesn't come in time.
   */
  requestPhoto(timeoutMs = 6000): Promise<Uint8Array | null> {
    const id = randomId(9);
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.photos.delete(id); resolve(null); }, timeoutMs);
      this.photos.set(id, { parts: [], done: (b) => { clearTimeout(timer); resolve(b); } });
      if (!this.send({ type: 'photo', id })) { clearTimeout(timer); this.photos.delete(id); resolve(null); }
    });
  }

  private onPhotoChunk(m: PhotoChunk): void {
    const p = this.photos.get(m.id);
    if (!p || m.n > 400 || m.i < 0 || m.i >= m.n) return;
    p.parts[m.i] = unb64u(m.data);
    p.parts.length = m.n;
    if ([...p.parts].every(Boolean)) {
      this.photos.delete(m.id);
      const parts = p.parts as Uint8Array[];
      const bytes = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
      let at = 0;
      for (const x of parts) { bytes.set(x, at); at += x.length; }
      p.done(bytes);
    }
  }

  private async ensureMic(): Promise<void> {
    if (this.mic) return;
    // Opening the microphone must not move the baby's sound to the earpiece.
    this.mic = await openWithSpeaker(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }));
    this.mic.getAudioTracks().forEach((t) => { t.enabled = false; });
    await this.aSender?.replaceTrack(this.mic.getAudioTracks()[0] ?? null);
  }

  private applyMic(): void {
    this.mic?.getAudioTracks().forEach((t) => { t.enabled = this.talking || this.showing; });
  }

  /** Turns talking on or off. Asks for the microphone the first time. */
  async setTalk(on: boolean): Promise<void> {
    this.talking = on;
    if (on) await this.ensureMic();
    this.applyMic();
    // The baby screen stops lullabies and noise, so the baby hears this parent's voice.
    this.send({ type: 'talk', on });
  }

  /** Shows this device's camera full screen on the baby screen (a two-way video call). */
  async setShowMe(on: boolean): Promise<MediaStream | null> {
    if (on) {
      this.cam ??= await openWithSpeaker(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }));
      await this.ensureMic();
      await this.vSender?.replaceTrack(this.cam.getVideoTracks()[0] ?? null);
      this.showing = true;
      this.applyMic();
      this.send({ type: 'show-parent', on: true });
      return this.cam;
    }
    this.showing = false;
    this.send({ type: 'show-parent', on: false });
    await this.vSender?.replaceTrack(null);
    this.cam?.getTracks().forEach((t) => t.stop());
    this.cam = null;
    this.applyMic();
    return null;
  }

  private teardown(): void {
    this.dc = null;
    this.pc?.close();
    this.pc = null;
  }

  hangup(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.answerTimer);
    if (this.session) this.sig.send(this.baby.id, { k: 'hangup', session: this.session });
    this.teardown();
    this.mic?.getTracks().forEach((t) => t.stop());
    this.cam?.getTracks().forEach((t) => t.stop());
    this.stopHiding();
    this.off();
  }
}

// ======================= baby side =======================

/** Keeps the screen picture cheap: about 480 px wide, 10 frames a second, 200 kbit/s. */
async function limitScreen(sender: RTCRtpSender, track: MediaStreamTrack): Promise<void> {
  try {
    const p = sender.getParameters();
    if (!p.encodings?.length) return;
    const width = track.getSettings().width ?? 480;
    p.encodings[0] = { ...p.encodings[0], maxBitrate: 200_000, maxFramerate: 10, scaleResolutionDownBy: Math.max(1, width / 480) };
    await sender.setParameters(p);
  } catch { /* the browser picks its own limits */ }
}
interface BabySession {
  pc: RTCPeerConnection;
  parentId: string;
  /** A guest: only what its parent-signed link allows (its camera only with Show me). */
  guest: boolean;
  allow: GuestPermission[];
  dc: RTCDataChannel | null;
  remote: MediaStream;
  /** Sends this device's camera; swapped in place when the camera changes. */
  cam: RTCRtpSender | null;
  /** Sends this device's microphone; swapped in place when the microphone is reopened. */
  mic: RTCRtpSender | null;
  ready: boolean;
  queue: RTCIceCandidateInit[];
}

export interface BabyHostEvents {
  command(cmd: BabyCommand, session: string): void;
  watchers(count: number): void;
  remote(session: string, stream: MediaStream | null): void;
}

/** Answers calls from trusted parent devices and live guests. Several can watch at once. */
export class BabyHost {
  private sessions = new Map<string, BabySession>();
  private seen = new Set<string>();
  private chain: Promise<void> = Promise.resolve();
  private off: () => void;
  private sweeper = 0;

  constructor(
    private me: DeviceKey,
    private sig: Signaling,
    private ice: () => Promise<RTCConfiguration>,
    private trusted: (id: string) => Peer | undefined,
    /** A baby screen that opens its camera only while watched may take a moment to answer. */
    private getStream: () => MediaStream | null | Promise<MediaStream | null>,
    private ev: BabyHostEvents,
    /** The baby screen's own picture, sent to parents as a small extra video. */
    private getScreen: () => MediaStreamTrack | null = () => null,
  ) {
    this.off = sig.on((m) => {
      if (m.t === 'signal') this.chain = this.chain.then(() => this.onSignal(m.from, m.data)).catch((e) => console.warn('signal', e));
    });
    // Ends calls whose permission ended: a guest's time ran out, or a device was removed.
    this.sweeper = window.setInterval(() => this.sweep(), 5000);
  }

  sweep(now = Date.now()): void {
    for (const [id, s] of [...this.sessions]) {
      if (mayWatch(this.trusted(s.parentId), now)) continue;
      this.sig.send(s.parentId, { k: 'hangup', session: id });
      this.close(id);
    }
  }

  private async onSignal(from: string, d: SignalData): Promise<void> {
    const parent = this.trusted(from);
    if (!mayWatch(parent)) return; // only verified parents, and guests within their time, may call
    if (d.k === 'offer') return this.onOffer(parent, d);
    const s = this.sessions.get(d.session);
    if (!s || s.parentId !== from) return;
    if (d.k === 'ice') {
      if (s.ready) await s.pc.addIceCandidate(d.c).catch(() => {});
      else s.queue.push(d.c);
    } else if (d.k === 'hangup') {
      this.close(d.session);
    }
  }

  private async onOffer(parent: Peer, d: Sdp): Promise<void> {
    const stream = await this.getStream();
    if (!stream) { this.sig.send(parent.id, { k: 'busy', session: d.session, reason: 'not-started' }); return; }
    if (this.seen.has(d.session) || !(await checkSdp(parent, this.me, d))) return;
    this.seen.add(d.session);
    for (const [id, s] of this.sessions) if (s.parentId === parent.id) this.close(id);

    const pc = new RTCPeerConnection(await this.ice());
    const guest = parent.role === 'guest';
    const allow = guest ? parent.allow ?? [] : [];
    const s: BabySession = { pc, parentId: parent.id, guest, allow, dc: null, remote: new MediaStream(), cam: null, mic: null, ready: false, queue: [] };
    this.sessions.set(d.session, s);
    pc.ontrack = (e) => {
      // A guest's voice plays only if its link allows talking or Show me; its camera only with Show me.
      const ok = e.track.kind === 'audio' ? allow.includes('talk') || allow.includes('show') : allow.includes('show');
      if (guest && !ok) { e.track.stop(); return; }
      s.remote.addTrack(e.track);
      this.ev.remote(d.session, s.remote);
    };
    pc.ondatachannel = (e) => {
      s.dc = e.channel;
      e.channel.onmessage = (m) => {
        try {
          const cmd = JSON.parse(String(m.data)) as BabyCommand;
          if (guest && !guestMaySend(allow, cmd)) return; // only what the parent allowed
          this.ev.command(cmd, d.session);
        } catch { /* ignore */ }
      };
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) this.sig.send(parent.id, { k: 'ice', session: d.session, c: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.close(d.session);
      this.ev.watchers(this.watchers());
    };

    await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
    for (const t of stream.getTracks()) {
      const sender = pc.addTrack(t, stream); // reuses the offered transceivers
      if (t.kind === 'video') s.cam = sender;
      else s.mic = sender;
    }
    // A parent that offered a second video line gets the screen picture on it.
    const screen = this.getScreen();
    const screenTx = pc.getTransceivers().find((t) => t.receiver.track.kind === 'video' && !t.sender.track);
    if (screen && screenTx) {
      screenTx.direction = 'sendonly';
      await screenTx.sender.replaceTrack(screen);
    }
    await pc.setLocalDescription(await pc.createAnswer());
    if (screen && screenTx) await limitScreen(screenTx.sender, screen);
    s.ready = true;
    for (const c of s.queue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    this.sig.send(parent.id, await signedSdp(this.me, parent.id, d.session, pc.localDescription!.toJSON()));
  }

  watchers(): number {
    return this.watchingParents().length;
  }

  /** Device ids (parents and guests) with a live connection. */
  watchingParents(): string[] {
    return [...new Set([...this.sessions.values()].filter((s) => s.pc.connectionState === 'connected').map((s) => s.parentId))];
  }

  /** The parent device a call session belongs to. */
  parentOf(session: string): string | null {
    return this.sessions.get(session)?.parentId ?? null;
  }

  /** Sends a message to one parent's call only (used for photos). */
  sendTo(session: string, msg: BabyMessage): boolean {
    const dc = this.sessions.get(session)?.dc;
    if (dc?.readyState !== 'open') return false;
    dc.send(JSON.stringify(msg));
    return true;
  }

  /** Sends a JPEG to one parent in pieces small enough for any browser's data channel. */
  async sendPhoto(session: string, id: string, blob: Blob): Promise<void> {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const size = 48 * 1024;
    const n = Math.ceil(bytes.length / size);
    for (let i = 0; i < n; i++) {
      if (!this.sendTo(session, { type: 'photo', id, i, n, data: b64u(bytes.subarray(i * size, (i + 1) * size)) })) return;
    }
  }

  /**
   * How loud this device's own microphone is right now (0 to 100), read from a live call. For
   * screens that cannot listen to the microphone themselves. Null when no parent is connected.
   */
  async soundLevel(): Promise<number | null> {
    const live = [...this.sessions.values()].find((s) => s.pc.connectionState === 'connected');
    if (!live) return null;
    let level: number | null = null;
    (await live.pc.getStats()).forEach((r: { type?: string; kind?: string; audioLevel?: number }) => {
      if (r.type === 'media-source' && r.kind === 'audio' && typeof r.audioLevel === 'number') level = r.audioLevel;
    });
    return level === null ? null : soundPercent(level);
  }

  /** Puts a new camera track on every call, without reconnecting (front and back camera). */
  async replaceVideo(track: MediaStreamTrack): Promise<void> {
    for (const s of this.sessions.values()) await s.cam?.replaceTrack(track).catch(() => {});
  }

  /** Puts a new microphone track on every call, without reconnecting. */
  async replaceAudio(track: MediaStreamTrack): Promise<void> {
    for (const s of this.sessions.values()) await s.mic?.replaceTrack(track).catch(() => {});
  }

  broadcast(status: BabyStatus): void {
    const text = JSON.stringify(status);
    // Guests see the room's levels, not who else is watching: only whether it's them on the screen, or someone else.
    const guestText = (id: string) => JSON.stringify({
      ...status, watching: [], showingParentId: status.showingParentId ? (status.showingParentId === id ? id : 'someone') : null,
    });
    for (const s of this.sessions.values()) if (s.dc?.readyState === 'open') s.dc.send(s.guest ? guestText(s.parentId) : text);
  }

  private close(id: string): void {
    const s = this.sessions.get(id);
    if (!s) return;
    this.sessions.delete(id);
    s.pc.close();
    this.ev.remote(id, null);
    this.ev.watchers(this.watchers());
  }

  /** A parent turned the camera off: tells every caller not to ring again, and hangs up. */
  stopAll(): void {
    for (const [id, s] of [...this.sessions]) {
      this.sig.send(s.parentId, { k: 'busy', session: id, reason: 'stopped' });
      this.close(id);
    }
  }

  closeAll(): void {
    for (const [id, s] of [...this.sessions]) {
      this.sig.send(s.parentId, { k: 'hangup', session: id });
      this.close(id);
    }
  }

  dispose(): void {
    clearInterval(this.sweeper);
    this.closeAll();
    this.off();
  }
}
