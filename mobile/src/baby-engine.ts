// This phone as the baby screen: camera and microphone go to the parents who watch, over the
// same encrypted calls as the web baby screen (BabyHost). While the app is open in front, the web
// baby screen's scenes, rest and sleep screens and sounds run in a WebView (baby-stage.tsx) and are
// driven by the parents' commands. There is no movement reading, photo or night view (see
// BabyStatus.basic); with the app closed the screen is just the quiet watcher (BabyStatus.scenes).
//
// The camera and microphone are on only while someone watches (or for a short while after), and a
// parent can turn them off from afar. Between watches the phone is "armed": nothing is recorded or
// sent (with "Listen for crying" on, only the loudness of the room is measured, on this phone), but
// the connection to the family stays up, so a parent who taps Watch gets the picture at
// once. A foreground service (modules/keep-alive) keeps all this running when the app is closed.
import InCallManager from 'react-native-incall-manager';
import { stageFor, type BabyCommand, type Mode } from '../../src/shared/protocol';
import type { StageState } from '../../src/client/baby/stage';
import { BabyHost } from '../../src/client/lib/call';
import { countCameras, facingOf, openCamera, type Facing } from '../../src/client/lib/camera';
import { nextLight } from '../../src/client/lib/light';
import { platform } from '../../src/client/lib/platform';
import type { Session } from '../../src/client/lib/session';
import { Listening } from '../../src/client/lib/listening';
import { soundPercent } from '../../src/client/lib/levels';
import { keepAlive, soundMeter } from '../modules/keep-alive';
import { openMedia } from './capture';
import { PhoneSong } from './phone-song';

export type PhoneMode = Mode;

/** How long a play session lasts before the screen rests, as on the web baby screen. */
const LIMIT_MIN = 20;

/** How long the camera stays on after the last parent leaves, in case they come right back. */
const IDLE_MS = 30_000;
/** How long it waits for the first parent after turning on. */
const FIRST_MS = 60_000;
/** A call that is starting gets the microphone to itself for this long. */
const CALLING_MS = 15_000;

export class PhoneBaby {
  stream: MediaStream | null = null;
  /** The camera of a parent who tapped Show me: it fills this screen. */
  shown: MediaStream | null = null;
  mode: PhoneMode = 'rest';
  /** Night light, 0 to 100. Always starts off. */
  light = 0;
  facing: Facing = 'user';
  cameras = 0;
  watching: string[] = [];
  private months = 2;
  private host: BabyHost | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private idle: ReturnType<typeof setTimeout> | undefined;
  private opening: Promise<MediaStream | null> | null = null;
  private remote = new Map<string, MediaStream>();
  private showing: string | null = null;
  private soundPeak = 0;
  private switching = false;
  private armed = false;
  /** "Listen for crying": alerts the parents' phones even when nobody watches. */
  readonly listening = new Listening();
  private callingUntil = 0;
  /** Sends a message to the scenes-and-sounds page, while a screen shows it. */
  private stageSend: ((m: object) => void) | null = null;
  private stageReady = false;
  private stageState: StageState | null = null;
  private volume = 0.5;
  private readonly song = new PhoneSong(() => this.sendStatus());
  /** Calls of parents talking right now: the sounds wait for them. */
  private talkers = new Set<string>();

  constructor(private s: Session, private changed: () => void, private note: { title: string; text: string }) {}

  /** Turns the baby screen on. Opens the camera and microphone once, to be allowed to; throws if blocked. */
  async arm(): Promise<void> {
    const kv = platform().kv;
    this.facing = (await kv.get<Facing>('facing')) ?? 'user';
    this.months = (await kv.get<number>('months')) ?? 2;
    await this.listening.load();
    // Video mode puts the parents' voices on the loudspeaker, and the screen stays on.
    InCallManager.start({ media: 'video' });
    InCallManager.setKeepScreenOn(true);
    InCallManager.setForceSpeakerphoneOn(true);
    const first = await this.open(); // asks for the permissions now, while a person is looking at the screen
    if (!first) throw new Error('camera');
    await keepAlive.start('camera', this.note.title, this.note.text);
    this.armed = true;
    void countCameras().then((n) => { this.cameras = n; });
    const s = this.s;
    this.host = new BabyHost(s.identity, s.sig, () => s.ice(), (id) => s.trustedPeer(id), () => this.ensureStream(), {
      command: (cmd, session) => { this.onCommand(cmd, session); this.sendStatus(); },
      watchers: () => this.onWatchers(),
      remote: (session, rs) => {
        if (rs) this.remote.set(session, rs);
        else {
          this.remote.delete(session);
          if (this.showing === session) this.showing = null;
          if (this.talkers.delete(session)) this.hush();
        }
        this.showParent();
      },
    });
    this.timers.push(
      setInterval(() => { void this.host?.soundLevel().then((v) => { if (v !== null) this.soundPeak = Math.max(this.soundPeak, v); }).catch(() => {}); }, 300),
      setInterval(() => { this.listen(); this.sendStatus(); }, 1000),
    );
    // Nobody is watching yet: the camera that was opened to get the permissions closes soon.
    this.scheduleIdle(FIRST_MS);
  }

  /** The camera and microphone, opened if they are not already (a parent is calling). */
  private ensureStream(): Promise<MediaStream | null> {
    this.callingUntil = Date.now() + CALLING_MS;
    soundMeter.stop();
    if (this.healthy() && this.stream) return Promise.resolve(this.stream);
    return this.open();
  }

  /** Once a second: the room's level, from the call while someone watches, else from the sound meter. */
  private listen(): void {
    const was = this.listening.deaf;
    let level: number | null | undefined;
    if (this.watching.length || Date.now() < this.callingUntil) {
      soundMeter.stop();
      level = this.watching.length ? this.soundPeak : undefined;
    } else if (this.listening.on) {
      const rms = soundMeter.start() ? soundMeter.take() : null;
      level = rms === null ? null : soundPercent(rms);
    } else soundMeter.stop();
    this.listening.tick(level);
    if (this.listening.deaf !== was) this.changed();
  }

  setListening(on: boolean): void { this.listening.set(on); this.changed(); }
  setListenLimit(limit: number): void { this.listening.setLimit(limit); this.changed(); }

  private open(): Promise<MediaStream | null> {
    this.opening ??= (async () => {
      try {
        this.stream = await openMedia(this.facing);
        this.facing = facingOf(this.stream.getVideoTracks()[0], this.facing);
        this.changed();
        return this.stream;
      } catch (e) {
        if (!this.armed) throw e; // the first time: the person sees why
        return null; // later: the parent hears that the baby screen can't start
      } finally {
        this.opening = null;
      }
    })();
    return this.opening;
  }

  /** Turns the camera and microphone off (calls must be closed first). */
  private release(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.changed();
  }

  private scheduleIdle(ms: number): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (!this.watching.length) this.release(); }, ms);
  }

  private onWatchers(): void {
    this.watching = this.host?.watchingParents() ?? [];
    if (this.watching.length) clearTimeout(this.idle);
    else if (this.stream) this.scheduleIdle(IDLE_MS);
    this.changed();
  }

  /** False when the camera stopped by itself (the phone took it back, for example after a call). */
  healthy(): boolean {
    return this.stream?.getVideoTracks()[0]?.readyState === 'live';
  }

  /** Back in front of the screen: if a parent is watching but the camera died, open it again. */
  recover(): void {
    if (this.stream && !this.healthy()) {
      this.release();
      this.host?.closeAll(); // parents reconnect and the camera opens again
    }
  }

  setMode(mode: PhoneMode): void {
    if (this.stageReady) this.toStage({ k: 'cmd', cmd: { type: 'mode', mode } });
    else this.mode = mode === 'sleep' ? 'sleep' : 'rest';
    this.update();
  }

  // ---------- scenes and sounds (the WebView page) ----------
  /** True while a screen shows the scenes-and-sounds page and it is ready. */
  get hasStage(): boolean { return this.stageReady; }

  attachStage(send: (m: object) => void): void {
    this.stageSend = send;
  }

  detachStage(): void {
    this.stageSend = null;
    this.stageReady = false;
    this.stageState = null;
    if (this.mode === 'play') this.mode = 'rest';
    this.update();
  }

  private toStage(m: object): void { this.stageSend?.(m); }

  /** A message from the page: it is ready (or ready again after being reloaded), or its state changed. */
  onStageMessage(raw: string): void {
    let m: { k: string; state?: StageState; text?: string };
    try { m = JSON.parse(raw); } catch { return; }
    if (m.k === 'ready') {
      this.stageReady = true;
      const was = this.stageState;
      this.toStage({ k: 'init', months: this.months, limitMin: LIMIT_MIN, mode: this.mode });
      // A page that was reloaded starts over: give it back what it was doing.
      if (was) {
        this.toStage({ k: 'cmd', cmd: { type: 'volume', value: was.volume } });
        for (const sound of was.ambient) this.toStage({ k: 'cmd', cmd: { type: 'ambient', sound, on: true } });
      }
      this.toStage({ k: 'hush', on: this.talkers.size > 0 });
      this.toStage({ k: 'showing', on: !!this.shown });
      this.update();
    } else if (m.k === 'state' && m.state) {
      this.stageState = m.state;
      this.mode = m.state.mode;
      if (m.state.months !== this.months) { this.months = m.state.months; void platform().kv.set('months', this.months); }
      this.update();
    } else if (m.k === 'error') {
      console.warn('Baby screen page:', m.text);
    }
  }

  private hush(): void {
    this.toStage({ k: 'hush', on: this.talkers.size > 0 });
    this.song.hush(this.talkers.size > 0);
  }

  private onCommand(cmd: BabyCommand, session: string): void {
    switch (cmd.type) {
      // Without the scenes page (the app is closed) there is no Play: a parent who asks gets the quiet screen.
      case 'mode':
        if (this.stageReady) this.toStage({ k: 'cmd', cmd });
        else this.mode = cmd.mode === 'sleep' ? 'sleep' : 'rest';
        break;
      case 'song':
        // Only a song id: the server checks the family when the file is fetched.
        if (cmd.id && typeof cmd.id === 'string') this.song.play(cmd.id, cmd.loop !== false, this.volume);
        else this.song.stop();
        break;
      case 'scene': case 'auto': case 'extend': case 'ambient': case 'volume':
        if (cmd.type === 'volume') { this.volume = Math.max(0, Math.min(1, Number(cmd.value) || 0)); this.song.setVolume(this.volume); }
        if (cmd.type === 'ambient' && !['noise', 'heart', 'lullaby'].includes(cmd.sound)) break;
        this.toStage({ k: 'cmd', cmd });
        break;
      case 'age':
        this.months = Math.max(0, Math.min(36, Math.round(Number(cmd.months) || 0)));
        void platform().kv.set('months', this.months);
        this.toStage({ k: 'cmd', cmd });
        break;
      case 'talk': if (cmd.on) this.talkers.add(session); else this.talkers.delete(session); this.hush(); break;
      case 'camera': if (cmd.facing === 'user' || cmd.facing === 'environment') void this.setCamera(cmd.facing); break;
      case 'light': this.setLight(cmd.level); break;
      case 'show-parent': this.showing = cmd.on ? session : this.showing === session ? null : this.showing; this.showParent(); return;
      case 'stop': this.stopFromParent(); return;
    }
    this.changed();
  }

  /** A parent turned the camera off: calls end, and it stays off until someone watches again. */
  private stopFromParent(): void {
    clearTimeout(this.idle);
    this.host?.stopAll();
    this.release();
  }

  /** The light lights the baby from the front, so turning it on also switches to the front camera. */
  private setLight(level: unknown): void {
    const was = this.light;
    this.light = nextLight(was, level);
    if (!was && this.light && this.facing !== 'user') void this.setCamera('user');
  }

  /** Switches between the front and back camera. Calls keep going; only the picture changes. */
  async setCamera(facing: Facing): Promise<void> {
    const stream = this.stream;
    if (!stream || this.switching || facing === this.facing) return;
    this.switching = true;
    const old = stream.getVideoTracks()[0];
    // Many phones open one camera at a time: close the old one first.
    old?.stop();
    let next = await openCamera(facing).catch(() => null);
    if (!next) {
      facing = this.facing; // that camera wouldn't open: back to the one we had
      next = await openCamera(facing).catch(() => null);
    }
    if (next && this.armed && this.stream === stream) {
      if (old) stream.removeTrack(old);
      stream.addTrack(next);
      this.facing = facingOf(next, facing);
      void platform().kv.set('facing', this.facing);
      await this.host?.replaceVideo(next);
    } else next?.stop();
    this.switching = false;
    this.update();
  }

  private showParent(): void {
    this.shown = (this.showing && this.remote.get(this.showing)) || null;
    this.toStage({ k: 'showing', on: !!this.shown });
    this.update();
  }

  private update(): void {
    this.sendStatus();
    this.changed();
  }

  private sendStatus(): void {
    if (!this.host) return;
    const st = this.stageReady ? this.stageState : null;
    this.host.broadcast({
      type: 'status',
      sound: Math.round(this.soundPeak),
      motion: 0,
      mode: this.mode,
      months: this.months,
      stage: stageFor(this.months).id,
      scene: st?.scene ?? null,
      auto: st?.auto ?? false,
      ambient: st?.ambient ?? [],
      volume: st?.volume ?? 0,
      left: st?.left ?? null,
      battery: null,
      camera: this.switching || this.healthy(),
      showingParent: !!this.showing,
      showingParentId: this.showing ? this.host.parentOf(this.showing) : null,
      watching: this.watching,
      facing: this.facing,
      cameras: this.cameras,
      night: false,
      light: this.light,
      song: this.song.id,
      basic: true,
      scenes: !!st,
      songs: true,
    });
    this.soundPeak = 0;
  }

  /** Turns the baby screen off: no camera, no microphone, no service. */
  disarm(): void {
    this.armed = false;
    clearTimeout(this.idle);
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.listening.stop();
    soundMeter.stop();
    this.host?.dispose();
    this.host = null;
    this.toStage({ k: 'hush', on: true }); // the page stops its sounds
    this.song.stop();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    keepAlive.stop();
    InCallManager.setKeepScreenOn(false);
    InCallManager.stop();
  }
}
