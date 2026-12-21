// Plays one of the family's songs on this phone's baby screen. The audio route needs the device's
// token, which a WebView cannot send, so the native player fetches it (with the same headers as
// every other request) and the page is not involved.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { SERVER_URL } from './config';
import { FADE_START, fadeIn } from '../../src/client/baby/fade';
import { authHeaders } from './tokens';

export class PhoneSong {
  private player: AudioPlayer | null = null;
  private loop = true;
  private volume = 0.5;
  private hushed = false;
  /** How far the gentle start has come: the song begins very quietly (see fade.ts). */
  private fade = 1;
  private stopFade: (() => void) | null = null;
  /** The song playing now. */
  id: string | null = null;

  constructor(private readonly changed: () => void) {}

  play(id: string, loop: boolean, volume: number): void {
    this.stop();
    this.id = id;
    this.loop = loop;
    this.volume = volume;
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => {});
    const p = createAudioPlayer({ uri: `${SERVER_URL}/api/songs/audio?id=${encodeURIComponent(id)}`, headers: authHeaders() });
    p.loop = loop;
    this.fade = FADE_START;
    p.volume = this.hushed ? 0 : volume * this.fade;
    this.stopFade = fadeIn((f) => { this.fade = f; if (this.player === p) this.apply(); });
    p.addListener('playbackStatusUpdate', (s) => {
      if (this.player === p && s.didJustFinish && !p.loop) this.stop();
    });
    this.player = p;
    p.play();
    this.changed();
  }

  stop(): void {
    this.stopFade?.();
    this.stopFade = null;
    const p = this.player;
    this.player = null;
    const was = this.id;
    this.id = null;
    if (p) { try { p.pause(); p.remove(); } catch { /* already gone */ } }
    if (was) this.changed();
  }

  setVolume(v: number): void {
    this.volume = v;
    this.apply();
  }

  /** While a parent talks, the song waits, as on the web baby screen. */
  hush(on: boolean): void {
    this.hushed = on;
    this.apply();
  }

  private apply(): void {
    if (this.player) this.player.volume = this.hushed ? 0 : this.volume * this.fade;
  }
}
