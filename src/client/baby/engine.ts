// The running baby screen: camera and microphone, scenes on a canvas, calls from parents,
// and on-device monitoring. The React screen around it only adds the grown-up panel.
import { stageFor, type BabyCommand, type BabyStatus, type Mode } from '../../shared/protocol.js';
import { BabyHost } from '../lib/call.js';
import { countCameras, facingOf, openCamera, setLowLight, type Facing } from '../lib/camera.js';
import { lightColor, nextLight } from '../lib/light.js';
import { soundPercent } from '../lib/levels.js';
import { prefs } from '../lib/prefs.js';
import { micConstraints, openWithSpeaker, preferSpeaker } from '../lib/speaker.js';
import type { Session } from '../lib/session.js';
import { sceneById, scenesFor, type Scene } from './scenes.js';
import { Sounds } from './sounds.js';

const ROTATE_SEC = 180;

export interface EngineElements {
  canvas: HTMLCanvasElement;
  selfVideo: HTMLVideoElement;
  parentVideo: HTMLVideoElement;
  voices: HTMLElement;
}

export interface EngineEvents {
  /** Parent devices watching right now changed. */
  watchers(ids: string[]): void;
  /** Mode, age or screen time changed (by a parent or by the timer). */
  changed(): void;
}

let warmSounds: Sounds | null = null;

/**
 * Call from inside a tap, before any await: browsers allow sound and full screen only
 * as a direct result of a tap.
 */
export function prepareFromTap(): void {
  warmSounds ??= new Sounds();
  warmSounds.unlock();
  document.documentElement.requestFullscreen?.().catch(() => {});
}

export class BabyEngine {
  readonly sounds: Sounds;
  stream: MediaStream | null = null;
  /** The canvas as video, so parents can see what the baby sees. Never includes the camera. */
  private screen: MediaStream | null = null;
  private host: BabyHost | null = null;
  private ctx: CanvasRenderingContext2D;
  private scene: Scene | null = null;
  private running = false;
  private timers: number[] = [];
  private wakeLock: WakeLockSentinel | null = null;
  private remoteStreams = new Map<string, MediaStream>();
  /** Call sessions of parents talking right now. */
  private talkers = new Set<string>();
  private battery: BabyStatus['battery'] = null;
  private soundPeak = 0;
  private motionPeak = 0;
  st = {
    months: 2,
    limitMin: 20,
    extraMin: 0,
    mode: 'play' as Mode,
    auto: true,
    playedSec: 0,
    sceneStart: 0,
    showing: null as string | null, // call session whose camera is shown full screen
    paused: false, // the grown-up panel is open
    facing: 'user' as Facing, // front camera faces the baby when the screen does; back camera is sharper at night
    night: false,
    /** Night light, 0 to 100. Always starts off. */
    light: 0,
    cameras: 0,
    /** The grown-ups forced the sound onto the loudspeaker (see setLoudspeaker). */
    loudspeaker: false,
  };
  private switching = false;
  private switchingMic = false;
  private analyser: AnalyserNode | null = null;

  constructor(private s: Session, private el: EngineElements, private ev: EngineEvents) {
    this.sounds = warmSounds ?? new Sounds();
    warmSounds = null;
    this.ctx = el.canvas.getContext('2d')!;
    this.st.months = prefs.get('months', 2);
    this.st.limitMin = prefs.get('limit', 20);
    // Car seat standby starts dark; parents can still change the screen from their phone.
    this.st.mode = this.st.limitMin === 0 || prefs.get('carStandby', false) ? 'sleep' : 'play';
    this.st.facing = prefs.get<Facing>('facing', 'user');
    this.st.loudspeaker = prefs.get('loudspeaker', false);
  }

  get stage() { return stageFor(this.st.months); }

  get watching(): string[] { return this.host?.watchingParents() ?? []; }

  /** Opens the camera and microphone and starts everything. Throws if the camera is blocked. */
  async start(): Promise<void> {
    this.sounds.unlock();
    const mic = await this.openMic();
    let video: MediaStreamTrack;
    try { video = await openCamera(this.st.facing); } catch (e) { mic.stop(); throw e; }
    this.st.facing = facingOf(video, this.st.facing);
    this.stream = new MediaStream([video, mic]);
    void countCameras().then((n) => { this.st.cameras = n; });
    this.el.selfVideo.srcObject = this.stream;
    void this.el.selfVideo.play().catch(() => {});
    try { this.screen = this.el.canvas.captureStream?.(10) ?? null; } catch { this.screen = null; }
    this.running = true;
    void this.lock();
    document.addEventListener('visibilitychange', this.onVis);
    this.setMode(this.st.mode);
    this.startCalls();
    this.startMonitoring();
    this.watchBattery();
    this.bindTouch();
    requestAnimationFrame(this.loop);
  }

  // ---------- microphone and speaker ----------
  /** The parents' voices and the lullabies must come out of the loudspeaker, not the earpiece. */
  private async openMic(): Promise<MediaStreamTrack> {
    const loud = this.st.loudspeaker;
    const devices = loud ? await navigator.mediaDevices.enumerateDevices().catch(() => []) : [];
    const open = (audio: MediaTrackConstraints) => openWithSpeaker(() => navigator.mediaDevices.getUserMedia({ audio }));
    const stream = await open(micConstraints(loud, devices)).catch((e) => {
      if (!loud) throw e;
      return open(micConstraints(loud)); // the named speaker wouldn't open: any microphone will do
    });
    return stream.getAudioTracks()[0]!;
  }

  /**
   * The grown-ups' button for a phone that plays through its earpiece: reopens the microphone and
   * the sound output on the loudspeaker. Calls keep going.
   */
  async setLoudspeaker(on: boolean): Promise<void> {
    const stream = this.stream;
    if (!stream || this.switchingMic) return;
    this.switchingMic = true;
    this.st.loudspeaker = on;
    const old = stream.getAudioTracks()[0];
    // A phone leaves call mode only once no microphone is open: close the old one first.
    old?.stop();
    let next = await this.openMic().catch(() => null);
    if (!next) {
      this.st.loudspeaker = !on; // that didn't open: back to how it was
      next = await this.openMic().catch(() => null);
    }
    if (!this.running || this.stream !== stream) { next?.stop(); this.switchingMic = false; return; }
    if (next) {
      if (old) stream.removeTrack(old);
      stream.addTrack(next);
      prefs.set('loudspeaker', this.st.loudspeaker);
      this.applyMic();
      await this.host?.replaceAudio(next);
      this.restartSound();
    }
    this.switchingMic = false;
    this.changed();
  }

  private restartSound(): void {
    this.sounds.reopen();
    this.listen();
    this.el.voices.querySelectorAll('audio').forEach((a) => {
      const voice = a.srcObject;
      a.srcObject = null;
      a.srcObject = voice;
      void a.play().catch(() => {});
    });
    preferSpeaker();
  }

  /**
   * On the forced loudspeaker there is no echo cancellation, so a parent who talks would hear their
   * own voice come back: this screen's microphone pauses meanwhile.
   */
  private applyMic(): void {
    const on = !(this.st.loudspeaker && this.talkers.size);
    this.stream?.getAudioTracks().forEach((t) => { t.enabled = on; });
  }

  // ---------- camera ----------
  /** Switches between the front and back camera. Calls keep going; only the picture changes. */
  async setCamera(facing: Facing): Promise<void> {
    const stream = this.stream;
    if (!stream || this.switching || facing === this.st.facing) return;
    this.switching = true;
    const old = stream.getVideoTracks()[0];
    // Many phones open one camera at a time: close the old one first.
    old?.stop();
    let next = await openCamera(facing).catch(() => null);
    if (!next) {
      facing = this.st.facing; // that camera wouldn't open: back to the one we had
      next = await openCamera(facing).catch(() => null);
      if (!next) { this.switching = false; this.changed(); return; }
    }
    if (!this.running || this.stream !== stream) { next.stop(); this.switching = false; return; }
    if (old) stream.removeTrack(old);
    stream.addTrack(next);
    this.st.facing = facingOf(next, facing);
    prefs.set('facing', this.st.facing);
    this.el.selfVideo.srcObject = stream;
    void this.el.selfVideo.play().catch(() => {});
    await this.host?.replaceVideo(next);
    if (this.st.night) await setLowLight(next, true);
    this.switching = false;
    this.changed();
  }

  async setNight(on: boolean): Promise<void> {
    this.st.night = on;
    await setLowLight(this.stream?.getVideoTracks()[0], on);
    this.changed();
  }

  /**
   * The night light: the whole screen glows a dim warm white instead of the scenes. It always
   * turns on very dim (nextLight). It lights the baby only from the front, so turning it on also
   * switches to the front camera.
   */
  setLight(level: number): void {
    const was = this.st.light;
    this.st.light = nextLight(was, level);
    if (!was && this.st.light && this.st.facing !== 'user') void this.setCamera('user');
    this.changed();
  }

  // ---------- grown-up controls ----------
  setAge(months: number): void {
    this.st.months = Math.max(0, Math.min(36, Math.round(months)));
    prefs.set('months', this.st.months);
    this.setScene();
    this.changed();
  }

  setLimit(min: number): void {
    this.st.limitMin = min;
    prefs.set('limit', min);
    if (min === 0) this.setMode('sleep');
    else { this.st.playedSec = 0; this.st.extraMin = 0; if (this.st.mode !== 'play') this.setMode('play'); }
    this.changed();
  }

  setMode(m: Mode): void {
    this.st.mode = m;
    if (m === 'play' && (!this.scene || !scenesFor(this.stage.id).includes(this.scene))) this.setScene();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.changed();
  }

  setPaused(on: boolean): void {
    this.st.paused = on;
    if (on && 'speechSynthesis' in window) speechSynthesis.cancel();
  }

  /** Seconds of screen time left, or null without a limit. */
  left(): number | null {
    return this.st.limitMin > 0 ? Math.max(0, Math.round((this.st.limitMin + this.st.extraMin) * 60 - this.st.playedSec)) : null;
  }

  private changed(): void { this.sendStatus(); this.ev.changed(); }

  private setScene(id?: string): void {
    const list = scenesFor(this.stage.id);
    const want = id ? sceneById(id) : undefined;
    this.scene = want && list.includes(want) ? want : list[Math.floor(Math.random() * list.length)]!;
    this.st.sceneStart = performance.now() / 1000;
    this.scene.start?.({ sounds: this.sounds });
  }

  private nextScene(): void {
    const list = scenesFor(this.stage.id);
    const i = this.scene ? list.indexOf(this.scene) : -1;
    this.setScene(list[(i + 1) % list.length]!.id);
  }

  // ---------- calls from parents ----------
  private startCalls(): void {
    const s = this.s;
    this.host = new BabyHost(s.identity, s.sig, () => s.ice(), (id) => s.trustedPeer(id), () => this.stream, {
      command: (cmd, session) => { this.onCommand(cmd, session); this.sendStatus(); },
      watchers: () => this.ev.watchers(this.watching),
      remote: (session, rs) => {
        this.el.voices.querySelector(`[data-session="${CSS.escape(session)}"]`)?.remove();
        if (!rs) {
          this.remoteStreams.delete(session);
          this.setTalking(session, false);
          if (this.st.showing === session) this.showParent(null);
          return;
        }
        this.remoteStreams.set(session, rs);
        // Each parent's voice plays here (they only send sound while talking).
        const a = document.createElement('audio');
        a.autoplay = true;
        a.dataset.session = session;
        a.srcObject = rs;
        this.el.voices.append(a);
        void a.play().catch(() => {});
        preferSpeaker();
        if (this.st.showing === session) this.showParent(session);
      },
    }, () => this.screen?.getVideoTracks()[0] ?? null);
  }

  /**
   * A parent talks: lullabies, noise and the heartbeat stop (they stay off afterwards; parents can
   * turn them on again), and the scenes stay quiet until every parent has stopped talking.
   */
  private setTalking(session: string, on: boolean): void {
    if (on) {
      this.talkers.add(session);
      this.sounds.stopAll();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    } else {
      this.talkers.delete(session);
    }
    this.sounds.hushed = this.talkers.size > 0;
    this.applyMic();
  }

  private showParent(session: string | null): void {
    const v = this.el.parentVideo;
    this.st.showing = session;
    const rs = session ? this.remoteStreams.get(session) : undefined;
    if (session && rs) {
      v.srcObject = rs;
      v.muted = true; // sound already plays through the voice element
      v.hidden = false;
      void v.play().catch(() => {});
      this.sounds.stopAll();
    } else {
      v.hidden = true;
      v.srcObject = null;
    }
  }

  private onCommand(cmd: BabyCommand, session: string): void {
    const st = this.st;
    switch (cmd.type) {
      case 'mode':
        if (cmd.mode === 'play') { st.playedSec = 0; st.extraMin = 0; if (st.limitMin === 0) st.limitMin = 20; }
        if (['play', 'rest', 'sleep'].includes(cmd.mode)) this.setMode(cmd.mode);
        break;
      case 'scene': st.auto = false; this.setScene(String(cmd.scene)); if (st.mode !== 'play') this.setMode('play'); break;
      case 'auto': st.auto = !!cmd.on; break;
      case 'age': this.setAge(Number(cmd.months) || 0); break;
      case 'extend': st.extraMin += 10; if (st.mode === 'rest') this.setMode('play'); break;
      case 'ambient':
        if (!['noise', 'heart', 'lullaby'].includes(cmd.sound)) break;
        if (cmd.on) this.sounds.start(cmd.sound); else this.sounds.stop(cmd.sound);
        break;
      case 'volume': this.sounds.setVolume(Number(cmd.value)); break;
      case 'song':
        // Only a family's own song id: the server checks the family again when the file is fetched.
        if (cmd.id === null) this.sounds.stopSong();
        else if (typeof cmd.id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(cmd.id) && !this.talkers.size) this.sounds.playSong(cmd.id, cmd.loop !== false);
        break;
      case 'talk': this.setTalking(session, !!cmd.on); break;
      case 'show-parent': this.showParent(cmd.on ? session : st.showing === session ? null : st.showing); break;
      case 'photo': void this.sendPhoto(session, String(cmd.id)); break;
      case 'camera': if (cmd.facing === 'user' || cmd.facing === 'environment') void this.setCamera(cmd.facing); break;
      case 'night': void this.setNight(!!cmd.on); break;
      case 'light': this.setLight(cmd.level); break;
    }
    this.ev.changed();
  }

  /**
   * A full-quality still from this device's own camera, for the parent who asked. Uses the camera's
   * photo mode where the browser has one (often far sharper than video), else a video frame.
   */
  private async sendPhoto(session: string, id: string): Promise<void> {
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(id)) return;
    const blob = await this.capturePhoto().catch(() => null);
    if (blob) await this.host?.sendPhoto(session, id, blob);
  }

  private async capturePhoto(): Promise<Blob | null> {
    const track = this.stream?.getVideoTracks()[0];
    const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto(): Promise<Blob> } }).ImageCapture;
    let source: CanvasImageSource | null = null;
    let w = 0, h = 0;
    if (track && IC) {
      try {
        const raw = await Promise.race([new IC(track).takePhoto(), new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 3000))]);
        const bmp = await createImageBitmap(raw);
        source = bmp; w = bmp.width; h = bmp.height;
      } catch { /* fall back to a video frame */ }
    }
    const v = this.el.selfVideo;
    if (!source) {
      if (v.readyState < 2 || v.videoWidth < 16) return null;
      source = v; w = v.videoWidth; h = v.videoHeight;
    }
    // Re-encode, so the photo carries no camera metadata, and keep it to a size a phone handles well.
    const scale = Math.min(1, 2560 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height);
    return new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
  }

  // ---------- monitoring (measured here; only levels are sent, over the encrypted channel) ----------
  private listen(): void {
    const actx = this.sounds.ctx!;
    this.analyser = actx.createAnalyser();
    this.analyser.fftSize = 1024;
    actx.createMediaStreamSource(this.stream!).connect(this.analyser);
  }

  private startMonitoring(): void {
    this.listen();
    const buf = new Float32Array(1024);
    const small = document.createElement('canvas');
    small.width = 80; small.height = 60;
    const sctx = small.getContext('2d', { willReadFrequently: true })!;
    let prev: Uint8Array | null = null;
    this.timers.push(
      window.setInterval(() => {
        this.analyser!.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        this.soundPeak = Math.max(this.soundPeak, soundPercent(Math.sqrt(sum / buf.length)));
      }, 100),
      window.setInterval(() => {
        const v = this.el.selfVideo;
        if (v.readyState < 2) return;
        sctx.drawImage(v, 0, 0, 80, 60);
        const px = sctx.getImageData(0, 0, 80, 60).data;
        const gray = new Uint8Array(80 * 60);
        for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4]! + px[i * 4 + 1]! + px[i * 4 + 2]!) / 3;
        if (prev) {
          let changed = 0;
          for (let i = 0; i < gray.length; i++) if (Math.abs(gray[i]! - prev[i]!) > 25) changed++;
          this.motionPeak = Math.max(this.motionPeak, Math.min(100, (changed / gray.length) * 400));
        }
        prev = gray;
      }, 500),
      window.setInterval(() => this.sendStatus(), 1000),
    );
  }

  private watchBattery(): void {
    (navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean; onlevelchange: unknown; onchargingchange: unknown }> })
      .getBattery?.().then((b) => {
        const upd = () => { this.battery = { level: Math.round(b.level * 100), charging: b.charging }; };
        upd(); b.onlevelchange = upd; b.onchargingchange = upd;
      }).catch(() => {});
  }

  private sendStatus(): void {
    if (!this.host) return;
    const st = this.st;
    this.host.broadcast({
      type: 'status',
      sound: Math.round(this.soundPeak),
      motion: Math.round(this.motionPeak),
      mode: st.mode,
      months: st.months,
      stage: this.stage.id,
      scene: this.scene?.id ?? null,
      auto: st.auto,
      ambient: this.sounds.playing(),
      song: this.sounds.songId,
      volume: this.sounds.volume,
      left: this.left(),
      battery: this.battery,
      camera: this.switching || this.stream?.getVideoTracks()[0]?.readyState === 'live',
      showingParent: !!st.showing,
      showingParentId: st.showing ? this.host.parentOf(st.showing) : null,
      watching: this.watching,
      facing: this.st.facing,
      cameras: this.st.cameras,
      night: this.st.night,
      light: this.st.light,
    });
    this.soundPeak = 0;
    this.motionPeak = 0;
  }

  // ---------- drawing ----------
  private last = performance.now() / 1000;
  private stars = Array.from({ length: 40 }, () => [Math.random(), Math.random(), Math.random()] as const);

  private drawNight(w: number, h: number, t: number, moon: boolean): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    if (!moon) return;
    for (const [x, y, p] of this.stars) {
      ctx.globalAlpha = 0.15 + 0.15 * Math.sin(t * 0.5 + p * 6);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x * w, y * h, 2, 2);
    }
    ctx.globalAlpha = 0.35;
    const r = Math.min(w, h) * 0.12;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2); ctx.fillStyle = '#f6e7b0'; ctx.fill();
    ctx.beginPath(); ctx.arc(w / 2 + r * 0.45, h / 2 - r * 0.3, r * 0.9, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
    ctx.globalAlpha = 1;
  }

  private loop = (): void => {
    if (!this.running) return;
    const st = this.st;
    const canvas = this.el.canvas;
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - this.last);
    this.last = now;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (st.paused) {
      st.sceneStart += dt; // the scene waits while grown-ups use the panel
      this.drawNight(w, h, now, true);
    } else {
      if (st.mode === 'play' && !st.showing) {
        st.playedSec += dt;
        if (st.limitMin > 0 && st.playedSec >= (st.limitMin + st.extraMin) * 60) this.setMode('rest');
        else if (st.auto && now - st.sceneStart > ROTATE_SEC) this.nextScene();
      }
      if (st.showing) this.drawNight(w, h, now, false);
      else if (st.mode === 'play' && this.scene) this.scene.frame(this.ctx, w, h, now - st.sceneStart, dt);
      else this.drawNight(w, h, now, st.mode === 'rest');
      if (st.light) { this.ctx.fillStyle = lightColor(st.light); this.ctx.fillRect(0, 0, w, h); }
    }
    requestAnimationFrame(this.loop);
  };

  // ---------- touch ----------
  private bindTouch(): void {
    const c = this.el.canvas;
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private onDown = (e: PointerEvent): void => {
    this.sounds.unlock();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    if (this.st.mode === 'play' && !this.st.paused) this.scene?.tap?.(e.clientX, e.clientY, performance.now() / 1000 - this.st.sceneStart);
  };

  private onMove = (e: PointerEvent): void => {
    if (!e.buttons || this.st.mode !== 'play' || this.st.paused) return;
    this.scene?.move?.(e.clientX, e.clientY, performance.now() / 1000 - this.st.sceneStart);
  };

  private onVis = (): void => {
    if (document.visibilityState !== 'visible') return;
    void this.lock();
    preferSpeaker();
  };

  private async lock(): Promise<void> {
    try { this.wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* unsupported */ }
  }

  stop(): void {
    if (!this.running && !this.stream) return;
    this.running = false;
    this.timers.forEach(clearInterval);
    this.host?.dispose();
    this.host = null;
    this.sounds.stopAll();
    void this.sounds.ctx?.close();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.screen?.getTracks().forEach((t) => t.stop());
    this.screen = null;
    void this.wakeLock?.release().catch(() => {});
    document.removeEventListener('visibilitychange', this.onVis);
    this.el.canvas.removeEventListener('pointerdown', this.onDown);
    this.el.canvas.removeEventListener('pointermove', this.onMove);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
}
