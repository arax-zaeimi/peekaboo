// This phone as the baby screen: camera and microphone go to the parents who watch, over the
// same encrypted calls as the web baby screen (BabyHost). It is the "basic" kind: a calm dark
// screen with a night light, no scenes or lullabies, no movement reading (see BabyStatus.basic).
import InCallManager from 'react-native-incall-manager';
import { stageFor, type BabyCommand } from '../../src/shared/protocol';
import { BabyHost } from '../../src/client/lib/call';
import { countCameras, facingOf, openCamera, type Facing } from '../../src/client/lib/camera';
import { nextLight } from '../../src/client/lib/light';
import { platform } from '../../src/client/lib/platform';
import type { Session } from '../../src/client/lib/session';
import { micConstraints } from '../../src/client/lib/speaker';

export type PhoneMode = 'rest' | 'sleep';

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
  private remote = new Map<string, MediaStream>();
  private showing: string | null = null;
  private soundPeak = 0;
  private switching = false;
  private running = false;

  constructor(private s: Session, private changed: () => void) {}

  /** Opens the camera and microphone. Throws if either is blocked. */
  async start(): Promise<void> {
    const kv = platform().kv;
    this.facing = (await kv.get<Facing>('facing')) ?? 'user';
    this.months = (await kv.get<number>('months')) ?? 2;
    // Video mode puts the parents' voices on the loudspeaker, and the screen stays on.
    InCallManager.start({ media: 'video' });
    InCallManager.setKeepScreenOn(true);
    InCallManager.setForceSpeakerphoneOn(true);
    try {
      const mic = (await navigator.mediaDevices.getUserMedia({ audio: micConstraints(false) })).getAudioTracks()[0]!;
      let video: MediaStreamTrack;
      try { video = await openCamera(this.facing); } catch (e) { mic.stop(); throw e; }
      this.facing = facingOf(video, this.facing);
      this.stream = new MediaStream([video, mic]);
    } catch (e) {
      this.stop();
      throw e;
    }
    this.running = true;
    void countCameras().then((n) => { this.cameras = n; });
    const s = this.s;
    this.host = new BabyHost(s.identity, s.sig, () => s.ice(), (id) => s.trustedPeer(id), () => this.stream, {
      command: (cmd, session) => { this.onCommand(cmd, session); this.sendStatus(); },
      watchers: () => { this.watching = this.host?.watchingParents() ?? []; this.changed(); },
      remote: (session, rs) => {
        if (rs) this.remote.set(session, rs);
        else {
          this.remote.delete(session);
          if (this.showing === session) this.showing = null;
        }
        this.showParent();
      },
    });
    this.timers.push(
      setInterval(() => { void this.host?.soundLevel().then((v) => { if (v !== null) this.soundPeak = Math.max(this.soundPeak, v); }).catch(() => {}); }, 300),
      setInterval(() => this.sendStatus(), 1000),
    );
  }

  /** False when the camera stopped (the phone took it back, for example after a call). */
  healthy(): boolean {
    return this.stream?.getVideoTracks()[0]?.readyState === 'live';
  }

  setMode(mode: PhoneMode): void {
    this.mode = mode;
    this.update();
  }

  private onCommand(cmd: BabyCommand, session: string): void {
    switch (cmd.type) {
      // This screen has no Play: a parent who asks for it gets the quiet screen.
      case 'mode': this.mode = cmd.mode === 'sleep' ? 'sleep' : 'rest'; break;
      case 'age': this.months = Math.max(0, Math.min(36, Math.round(Number(cmd.months) || 0))); void platform().kv.set('months', this.months); break;
      case 'camera': if (cmd.facing === 'user' || cmd.facing === 'environment') void this.setCamera(cmd.facing); break;
      case 'light': this.setLight(cmd.level); break;
      case 'show-parent': this.showing = cmd.on ? session : this.showing === session ? null : this.showing; this.showParent(); break;
    }
    this.changed();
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
    if (next && this.running && this.stream === stream) {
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
    this.update();
  }

  private update(): void {
    this.sendStatus();
    this.changed();
  }

  private sendStatus(): void {
    if (!this.host) return;
    this.host.broadcast({
      type: 'status',
      sound: Math.round(this.soundPeak),
      motion: 0,
      mode: this.mode,
      months: this.months,
      stage: stageFor(this.months).id,
      scene: null,
      auto: false,
      ambient: [],
      volume: 0,
      left: null,
      battery: null,
      camera: this.switching || this.healthy(),
      showingParent: !!this.showing,
      showingParentId: this.showing ? this.host.parentOf(this.showing) : null,
      watching: this.watching,
      facing: this.facing,
      cameras: this.cameras,
      night: false,
      light: this.light,
      basic: true,
    });
    this.soundPeak = 0;
  }

  stop(): void {
    this.running = false;
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.host?.dispose();
    this.host = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    InCallManager.setKeepScreenOn(false);
    InCallManager.stop();
  }
}
