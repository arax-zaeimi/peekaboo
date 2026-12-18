// Car mode, parent's phone: watches and listens to the car seat phone, over a direct connection
// with no internet (see src/client/lib/direct.ts), and can talk back, switch the camera, set the
// night light and turn the camera off and on.
//
// Like the car seat side, it lives outside the screens (see car-runtime.ts), and a service keeps
// the sound playing if the app is closed.
import { Vibration } from 'react-native';
import InCallManager from 'react-native-incall-manager';
import { DirectLink, NoNetworkError, whileNoNetwork, type LinkState, type SeatStatus } from '../../src/client/lib/direct';
import { platform } from '../../src/client/lib/platform';
import { keepAlive } from '../modules/keep-alive';

export type ParentStep = 'show' | 'live' | 'lost';
export type ParentProblem = '' | 'noNetwork' | 'notCarCode' | 'mic';

/** Sound at or above this level, three seconds in a row, is "your baby is making noise". */
const DEFAULT_LOUD = 60;

export class CarParent {
  step: ParentStep = 'show';
  /** The QR code for the car seat phone to scan back. */
  answer = '';
  status: SeatStatus | null = null;
  /** The car seat phone's camera and sound. */
  remote: MediaStream | null = null;
  muted = false;
  talking = false;
  loud = false;
  problem: ParentProblem = '';
  private link: DirectLink | null = null;
  private mic: MediaStream | null = null;
  private loudFor = 0;
  private loudLimit = DEFAULT_LOUD;
  private loudTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private changed: () => void, private note: { title: string; text: string }) {}

  /** Reads the car seat phone's code and makes the code to show back. Throws NoNetworkError or Error('not-a-car-code'). */
  async join(code: string): Promise<void> {
    this.loudLimit = (await platform().kv.get<{ sound: number }>('thresholds'))?.sound ?? DEFAULT_LOUD;
    InCallManager.start({ media: 'video' });
    InCallManager.setKeepScreenOn(true);
    InCallManager.setForceSpeakerphoneOn(true);
    let l: DirectLink | null = null;
    const make = (): DirectLink => {
      const link: DirectLink = new DirectLink('parent', {
        state: (s: LinkState) => {
          if (this.link !== link) return;
          if (s === 'live') { this.step = 'live'; this.changed(); }
          else if (s === 'lost') this.lost();
        },
        message: (m) => { if (this.link === link && m.type === 'status') this.onStatus(m as unknown as SeatStatus); },
        stream: (rs) => { this.remote = rs; this.changed(); },
      });
      l?.close();
      this.link = l = link;
      return link;
    };
    try {
      this.answer = await whileNoNetwork(() => make().answer(code));
    } catch (e) {
      this.end();
      throw e instanceof NoNetworkError ? e : new Error('not-a-car-code');
    }
    if (this.link !== l) return;
    await keepAlive.start('listen', this.note.title, this.note.text);
    this.step = 'show';
    this.changed();
  }

  private onStatus(s: SeatStatus): void {
    this.status = s;
    this.loudFor = s.sound >= this.loudLimit ? this.loudFor + 1 : 0;
    if (this.loudFor === 3) {
      Vibration.vibrate([0, 400, 200, 400]);
      this.loud = true;
      clearTimeout(this.loudTimer);
      this.loudTimer = setTimeout(() => { this.loud = false; this.changed(); }, 8000);
    }
    this.changed();
  }

  setMuted(on: boolean): void {
    this.muted = on;
    this.remote?.getAudioTracks().forEach((t) => { t.enabled = !on; });
    this.changed();
  }

  /** Talk to the baby: this phone's microphone goes to the car seat phone while it is on. */
  async talk(on: boolean): Promise<void> {
    const sender = this.link?.audioSender();
    if (!sender) return;
    try {
      if (on) {
        this.mic ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        await sender.replaceTrack(this.mic.getAudioTracks()[0] ?? null);
      }
      this.mic?.getAudioTracks().forEach((t) => { t.enabled = on; });
      this.talking = on;
      this.problem = '';
    } catch {
      this.talking = false;
      this.problem = 'mic';
    }
    this.changed();
  }

  /** A command for the car seat phone: camera, light, cam (camera off and on). */
  send(cmd: { type: 'camera'; facing: 'user' | 'environment' } | { type: 'light'; level: number } | { type: 'cam'; on: boolean }): void {
    this.link?.send(cmd);
  }

  private lost(): void {
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.talking = false;
    this.remote = null;
    this.step = 'lost';
    this.changed();
  }

  /** Leaves car mode: the connection closes and the service stops. */
  end(): void {
    clearTimeout(this.loudTimer);
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    const l = this.link;
    this.link = null;
    l?.close();
    keepAlive.stop();
    InCallManager.setKeepScreenOn(false);
    InCallManager.stop();
  }
}
