// Car mode, car seat phone: this phone watches the baby and the other phone watches this one.
// The two connect straight to each other over a hotspot or shared Wi-Fi, with no internet and no
// account (see src/client/lib/direct.ts: the phones show each other QR codes).
//
// Like the baby screen, this lives outside the screens (see car-runtime.ts) and a foreground
// service (modules/keep-alive) keeps it running when the app is closed. The other phone can turn
// the camera off and on from afar; this phone's own panel stops car mode altogether.
import InCallManager from 'react-native-incall-manager';
import { countCameras, facingOf, openCamera, type Facing } from '../../src/client/lib/camera';
import { DirectLink, NoNetworkError, whileNoNetwork, type LinkState, type SeatStatus } from '../../src/client/lib/direct';
import { nextLight } from '../../src/client/lib/light';
import { platform } from '../../src/client/lib/platform';
import { keepAlive } from '../modules/keep-alive';
import { openMedia } from './capture';

export type SeatStep = 'code' | 'scan' | 'connecting' | 'live' | 'lost';
/** What went wrong, for the screen to say in the phone's language. */
export type SeatProblem = '' | 'noNetwork' | 'failed' | 'camera';

/** How long the other phone has to answer a code before the phones are said not to find each other. */
const ANSWER_MS = 25_000;

export class CarSeat {
  step: SeatStep = 'code';
  problem: SeatProblem = '';
  /** The QR code for the other phone to scan; empty while it is being made. */
  code = '';
  cameraOn = false;
  facing: Facing = 'user';
  cameras = 0;
  /** Night light, 0 to 100: the screen glows, at the level the other phone sets. */
  light = 0;
  private link: DirectLink | null = null;
  /** The camera and microphone, while they are on. */
  private stream: MediaStream | null = null;
  /** The two lines to the other phone; they stay while the camera is off (see setCameraOn). */
  private senders: { video: RTCRtpSender; audio: RTCRtpSender } | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private answerTimer: ReturnType<typeof setTimeout> | undefined;
  private soundPeak = 0;
  private switching = false;
  private ended = false;

  constructor(private changed: () => void, private note: { title: string; text: string }) {}

  /** Turns car mode on and makes the first code. Throws if the camera or microphone is blocked. */
  async begin(): Promise<void> {
    this.facing = (await platform().kv.get<Facing>('carFacing')) ?? 'user';
    InCallManager.start({ media: 'video' });
    InCallManager.setKeepScreenOn(true);
    InCallManager.setForceSpeakerphoneOn(true);
    // Asks for the permissions now, while a person is looking at the screen; they stay allowed for later.
    this.closeMedia(await openMedia(this.facing));
    await keepAlive.start('camera', this.note.title, this.note.text);
    void countCameras().then((n) => { this.cameras = n; this.changed(); });
    await this.newCode();
  }

  /** A fresh connection and its code: on Start, and on "Connect again". */
  async newCode(): Promise<void> {
    this.dropLink();
    this.problem = '';
    this.code = '';
    this.step = 'code';
    this.changed();
    let l: DirectLink | null = null;
    const make = (): DirectLink => {
      const link: DirectLink = new DirectLink('seat', {
        state: (s: LinkState) => {
          if (this.link !== link) return;
          if (s === 'live') void this.goLive(link);
          else if (s === 'lost') this.lost();
        },
        message: (m) => { if (this.link === link) this.onCommand(m); },
      });
      l?.close();
      this.link = l = link;
      return link;
    };
    try {
      const code = await whileNoNetwork(() => make().offer());
      if (this.link !== l) return;
      this.code = code;
    } catch (e) {
      if (this.link !== l) return;
      this.problem = e instanceof NoNetworkError ? 'noNetwork' : 'failed';
    }
    this.changed();
  }

  /** The other phone's code, scanned: the phones then find each other by themselves. */
  async accept(answer: string): Promise<void> {
    const l = this.link;
    if (!l || this.step === 'connecting') return;
    this.step = 'connecting';
    this.problem = '';
    this.changed();
    try {
      await l.accept(answer);
    } catch {
      this.problem = 'failed';
      this.step = 'code';
      this.changed();
      return;
    }
    // No answer in time: almost always not on the same Wi-Fi or hotspot.
    this.answerTimer = setTimeout(() => {
      if (this.link === l && l.state === 'connecting') { this.problem = 'failed'; this.lost(); }
    }, ANSWER_MS);
  }

  showScanner(on: boolean): void {
    if (this.step !== 'code' && this.step !== 'scan') return;
    this.step = on ? 'scan' : 'code';
    this.problem = '';
    this.changed();
  }

  /** Connected: the camera turns on, and camera and microphone go to the other phone. */
  private async goLive(l: DirectLink): Promise<void> {
    clearTimeout(this.answerTimer);
    this.step = 'live';
    this.problem = '';
    this.changed();
    this.timers.push(
      setInterval(() => { void l.soundLevel().then((v) => { if (v !== null) this.soundPeak = Math.max(this.soundPeak, v); }).catch(() => {}); }, 300),
      setInterval(() => this.report(), 1000),
    );
    await this.setCameraOn(true, l);
  }

  /** Camera and microphone on or off. Off: nothing is recorded or sent until it is turned on again. */
  async setCameraOn(on: boolean, link = this.link): Promise<void> {
    if (!link || this.link !== link || on === this.cameraOn) return;
    if (!on) {
      this.closeMedia(this.stream);
      await Promise.all([this.senders?.video.replaceTrack(null), this.senders?.audio.replaceTrack(null)]).catch(() => {});
      this.changed();
      this.report();
      return;
    }
    let stream: MediaStream;
    try {
      stream = await openMedia(this.facing);
    } catch {
      this.problem = 'camera';
      this.changed();
      return;
    }
    if (this.link !== link || this.ended) { this.closeMedia(stream); return; }
    this.problem = '';
    const [video, audio] = [stream.getVideoTracks()[0]!, stream.getAudioTracks()[0]!];
    this.facing = facingOf(video, this.facing);
    this.stream = stream;
    if (this.senders) await Promise.all([this.senders.video.replaceTrack(video), this.senders.audio.replaceTrack(audio)]).catch(() => {});
    else this.senders = { video: link.addTrack(video, stream), audio: link.addTrack(audio, stream) };
    this.cameraOn = true;
    this.changed();
    this.report();
  }

  /** Switches between the front and back camera. The picture changes; the connection stays. */
  async setCamera(facing: Facing): Promise<void> {
    const stream = this.stream;
    const senders = this.senders;
    if (!stream || !senders || this.switching || facing === this.facing) return;
    this.switching = true;
    const old = stream.getVideoTracks()[0];
    old?.stop(); // many phones open one camera at a time
    let next = await openCamera(facing).catch(() => null);
    if (!next) {
      facing = this.facing; // that camera wouldn't open: back to the one we had
      next = await openCamera(facing).catch(() => null);
    }
    if (next && this.stream === stream) {
      if (old) stream.removeTrack(old);
      stream.addTrack(next);
      await senders.video.replaceTrack(next).catch(() => {});
      this.facing = facingOf(next, facing);
      void platform().kv.set('carFacing', this.facing);
    } else next?.stop();
    this.switching = false;
    this.changed();
  }

  private onCommand(m: Record<string, unknown>): void {
    if (m.type === 'camera' && (m.facing === 'user' || m.facing === 'environment')) void this.setCamera(m.facing);
    else if (m.type === 'cam') void this.setCameraOn(!!m.on);
    else if (m.type === 'light') {
      const was = this.light;
      this.light = nextLight(was, m.level);
      // The screen lights the baby only from the front.
      if (!was && this.light && this.facing !== 'user') void this.setCamera('user');
      this.changed();
      this.report();
    }
    // Night view is a web camera feature; this phone ignores it.
  }

  /** The level and settings, to the other phone, over the encrypted link. */
  private report(): void {
    const status: SeatStatus = {
      sound: Math.round(this.soundPeak), battery: null, facing: this.facing, cameras: this.cameras, night: false, light: this.light, camera: this.cameraOn,
    };
    this.soundPeak = 0;
    this.link?.send({ type: 'status', ...status });
  }

  /** The other phone went away (or never answered): the camera closes and a new code can be made. */
  private lost(): void {
    this.stopTimers();
    clearTimeout(this.answerTimer);
    this.dropLink();
    this.step = 'lost';
    this.changed();
  }

  private closeMedia(stream: MediaStream | null | undefined): void {
    stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.cameraOn = false;
  }

  private stopTimers(): void {
    this.timers.forEach(clearInterval);
    this.timers = [];
  }

  private dropLink(): void {
    this.stopTimers();
    clearTimeout(this.answerTimer);
    const l = this.link;
    this.link = null;
    this.closeMedia(this.stream);
    this.senders = null;
    this.light = 0;
    l?.close();
  }

  /** Stops car mode: no camera, no microphone, no service. */
  end(): void {
    this.ended = true;
    this.dropLink();
    keepAlive.stop();
    InCallManager.setKeepScreenOn(false);
    InCallManager.stop();
  }
}
