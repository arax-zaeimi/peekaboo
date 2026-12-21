// All sounds are synthesized with Web Audio: no audio files to ship or license.
import { FADE_START, fadeIn } from './fade.js';
import type { Ambient } from '../../shared/protocol.js';

export class Sounds {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private loops: Partial<Record<Ambient, { stop(): void }>> = {};
  volume = 0.5;

  /** Must be called from a user gesture: browsers block audio otherwise. */
  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Opens a new sound output and restarts what was playing: phones pick the speaker when one opens. */
  reopen(): void {
    if (!this.ctx) return;
    const playing = this.playing();
    const song = this.songId ? { id: this.songId, loop: this.songLoop } : null;
    this.stopAll();
    void this.ctx.close();
    this.ctx = null;
    this.unlock();
    playing.forEach((sound) => this.start(sound));
    if (song) this.playSong(song.id, song.loop);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.1);
    if (this.song) this.song.volume = this.volume * this.songFade;
  }

  /** While a parent talks, the scenes' own sounds wait (the baby should hear the parent). */
  hushed = false;

  tone(freq: number, { at = 0, dur = 0.6, type = 'sine' as OscillatorType, gain = 0.25, attack = 0.02, out = null as AudioNode | null } = {}): void {
    if (!this.ctx || !this.master || (this.hushed && !out)) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Pentatonic, so any sequence of chimes sounds pleasant. */
  chime(note = 0): void {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const f = scale[((note % scale.length) + scale.length) % scale.length]!;
    this.tone(f, { dur: 1.2, gain: 0.18 });
    this.tone(f * 2, { dur: 0.6, gain: 0.05 });
  }

  pop(): void {
    if (!this.ctx || !this.master || this.hushed) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(900, t);
    o.frequency.exponentialRampToValueAtTime(200, t + 0.12);
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.2);
  }

  start(sound: Ambient): void {
    if (!this.ctx || this.loops[sound]) return;
    if (sound === 'noise') this.loops.noise = this.startNoise();
    if (sound === 'heart') this.loops.heart = this.startHeartbeat();
    if (sound === 'lullaby') this.loops.lullaby = this.startLullaby();
  }

  stop(sound: Ambient): void {
    this.loops[sound]?.stop();
    delete this.loops[sound];
  }

  stopAll(): void {
    (Object.keys(this.loops) as Ambient[]).forEach((k) => this.stop(k));
    this.stopSong();
  }

  /** One of the family's songs (an MP3 the server keeps), played through the page's own audio. */
  private song: HTMLAudioElement | null = null;
  songId: string | null = null;
  private songLoop = true;
  /** 0 to 1: how far the gentle start has come (see fade.ts). */
  private songFade = 1;
  private stopFade: (() => void) | null = null;

  playSong(id: string, loop: boolean): void {
    this.stopSong();
    const a = new Audio(`/api/songs/audio?id=${encodeURIComponent(id)}`);
    a.loop = loop;
    this.songFade = FADE_START;
    a.volume = this.volume * this.songFade;
    this.stopFade = fadeIn((f) => { this.songFade = f; if (this.song === a) a.volume = this.volume * f; });
    const done = () => { if (this.song === a) { this.song = null; this.songId = null; } };
    a.addEventListener('ended', done);
    a.addEventListener('error', done);
    this.song = a;
    this.songId = id;
    this.songLoop = loop;
    void a.play().catch(done);
  }

  stopSong(): void {
    this.stopFade?.();
    this.stopFade = null;
    const a = this.song;
    this.song = null;
    this.songId = null;
    if (!a) return;
    a.pause();
    a.removeAttribute('src');
    a.load();
  }

  playing(): Ambient[] { return Object.keys(this.loops) as Ambient[]; }

  private startNoise(): { stop(): void } {
    const ctx = this.ctx!;
    // Pink-ish noise: softer than white noise, closer to a "shhh".
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200;
    src.connect(lp).connect(g).connect(this.master!);
    src.start();
    return {
      stop: () => {
        const t = ctx.currentTime;
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + 1.5);
        src.stop(t + 1.6);
      },
    };
  }

  /**
   * A loop's own volume control. Its notes are scheduled ahead of time, so stopping a loop must
   * also silence the notes already scheduled: fade this out and cut it off.
   */
  private bus(): { out: GainNode; stop(): void } {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.connect(this.master!);
    return {
      out,
      stop: () => {
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t);
        out.gain.setValueAtTime(out.gain.value, t);
        out.gain.linearRampToValueAtTime(0, t + 0.3);
        setTimeout(() => out.disconnect(), 400);
      },
    };
  }

  private startHeartbeat(): { stop(): void } {
    const bus = this.bus();
    const beat = () => {
      this.tone(55, { dur: 0.18, gain: 0.5, attack: 0.01, out: bus.out });
      this.tone(50, { at: 0.28, dur: 0.22, gain: 0.35, attack: 0.01, out: bus.out });
    };
    beat();
    const id = window.setInterval(beat, 1000); // about 60 bpm, like a resting adult heart
    return { stop: () => { clearInterval(id); bus.stop(); } };
  }

  private startLullaby(): { stop(): void } {
    // Twinkle, Twinkle, Little Star (traditional), as soft music-box notes.
    const C = 523.25, D = 587.33, E = 659.25, F = 698.46, G = 783.99, A = 880;
    const tune = [C, C, G, G, A, A, G, 0, F, F, E, E, D, D, C, 0, G, G, F, F, E, E, D, 0, G, G, F, F, E, E, D, 0];
    const step = 0.55;
    const bus = this.bus();
    const play = () => tune.forEach((f, i) => {
      if (!f) return;
      this.tone(f, { at: i * step, dur: 1.4, gain: 0.12, type: 'triangle', out: bus.out });
      this.tone(f / 2, { at: i * step, dur: 1.0, gain: 0.04, out: bus.out });
    });
    play();
    const id = window.setInterval(play, tune.length * step * 1000 + 1500);
    return { stop: () => { clearInterval(id); bus.stop(); } };
  }

  say(text: string): void {
    if (!('speechSynthesis' in window) || this.hushed) return;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.8;
    u.pitch = 1.3;
    u.volume = Math.min(1, this.volume * 1.6);
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
}
