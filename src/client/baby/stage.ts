// The baby screen's picture and sound without the camera or the calls: scenes on a canvas, the rest
// and sleep screens, noise, heartbeat and lullaby, and the screen-time limit. The phone app runs this
// inside a WebView (mobile/src/baby-stage.tsx) and drives it with the same commands a parent sends,
// so the phone behaves like the web baby screen. The web baby screen has its own copy of this logic
// in engine.ts, tied to its camera and calls.
import { stageFor, type Ambient, type BabyCommand, type Mode } from '../../shared/protocol.js';
import { drawNight, makeStars } from './night.js';
import { sceneById, scenesFor, type Scene } from './scenes.js';
import { Sounds } from './sounds.js';

const ROTATE_SEC = 180;
const AMBIENT: Ambient[] = ['noise', 'heart', 'lullaby'];

/** What the phone needs to tell the parents (the parts of BabyStatus that live here). */
export interface StageState {
  mode: Mode;
  scene: string | null;
  auto: boolean;
  ambient: Ambient[];
  volume: number;
  left: number | null;
  months: number;
}

export class Stage {
  readonly sounds = new Sounds();
  private ctx: CanvasRenderingContext2D;
  private scene: Scene | null = null;
  private months = 2;
  private limitMin = 20;
  private extraMin = 0;
  private mode: Mode = 'rest';
  private auto = true;
  private playedSec = 0;
  private sceneStart = 0;
  /** A parent's camera fills the screen, so the scenes wait. */
  private showing = false;
  private running = false;
  private last = performance.now() / 1000;
  private stars = makeStars();
  private timer = 0;

  constructor(private canvas: HTMLCanvasElement, private report: (s: StageState) => void) {
    this.ctx = canvas.getContext('2d')!;
  }

  private get stageId() { return stageFor(this.months).id; }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.timer = window.setInterval(() => this.changed(), 1000);
    requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    clearInterval(this.timer);
    this.sounds.stopAll();
    void this.sounds.ctx?.close();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
  }

  /** The starting point the phone remembers: age, screen time and what the screen was last doing. */
  configure(o: { months: number; limitMin: number; mode: Mode }): void {
    this.months = Math.max(0, Math.min(36, Math.round(o.months)));
    this.limitMin = o.limitMin;
    this.setMode(o.mode);
    this.changed();
  }

  /** Browsers start sound only after a touch; the phone's WebView may not need one, but this is harmless. */
  unlock(): void { this.sounds.unlock(); }

  command(cmd: BabyCommand): void {
    switch (cmd.type) {
      case 'mode':
        if (cmd.mode === 'play') { this.playedSec = 0; this.extraMin = 0; if (this.limitMin === 0) this.limitMin = 20; }
        if (['play', 'rest', 'sleep'].includes(cmd.mode)) this.setMode(cmd.mode);
        break;
      case 'scene': this.auto = false; this.setScene(String(cmd.scene)); if (this.mode !== 'play') this.setMode('play'); break;
      case 'auto': this.auto = !!cmd.on; break;
      case 'age': this.months = Math.max(0, Math.min(36, Math.round(Number(cmd.months) || 0))); this.setScene(); break;
      case 'extend': this.extraMin += 10; if (this.mode === 'rest') this.setMode('play'); break;
      case 'ambient':
        if (!AMBIENT.includes(cmd.sound)) break;
        this.sounds.unlock();
        if (cmd.on) this.sounds.start(cmd.sound); else this.sounds.stop(cmd.sound);
        break;
      case 'volume': this.sounds.setVolume(Number(cmd.value)); break;
    }
    this.changed();
  }

  /** A parent is talking: sounds stop and stay off, so the baby hears the parent. */
  hush(on: boolean): void {
    this.sounds.hushed = on;
    if (on) this.sounds.stopAll();
    this.changed();
  }

  /** A parent's camera is on the screen: no scenes or sounds meanwhile. */
  setShowing(on: boolean): void {
    this.showing = on;
    if (on) this.sounds.stopAll();
    this.changed();
  }

  state(): StageState {
    return {
      mode: this.mode,
      scene: this.mode === 'play' ? this.scene?.id ?? null : null,
      auto: this.auto,
      ambient: this.sounds.playing(),
      volume: this.sounds.volume,
      left: this.limitMin > 0 ? Math.max(0, Math.round((this.limitMin + this.extraMin) * 60 - this.playedSec)) : null,
      months: this.months,
    };
  }

  private changed(): void { this.report(this.state()); }

  private setMode(m: Mode): void {
    this.mode = m;
    if (m === 'play' && (!this.scene || !scenesFor(this.stageId).includes(this.scene))) this.setScene();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }

  private setScene(id?: string): void {
    const list = scenesFor(this.stageId);
    const want = id ? sceneById(id) : undefined;
    this.scene = want && list.includes(want) ? want : list[Math.floor(Math.random() * list.length)]!;
    this.sceneStart = performance.now() / 1000;
    this.scene.start?.({ sounds: this.sounds });
  }

  private nextScene(): void {
    const list = scenesFor(this.stageId);
    const i = this.scene ? list.indexOf(this.scene) : -1;
    this.setScene(list[(i + 1) % list.length]!.id);
  }

  private loop = (): void => {
    if (!this.running) return;
    const canvas = this.canvas;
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
    if (this.mode === 'play' && !this.showing) {
      this.playedSec += dt;
      if (this.limitMin > 0 && this.playedSec >= (this.limitMin + this.extraMin) * 60) { this.setMode('rest'); this.changed(); }
      else if (this.auto && now - this.sceneStart > ROTATE_SEC) this.nextScene();
    }
    if (this.mode === 'play' && !this.showing && this.scene) {
      this.scene.frame(this.ctx, w, h, now - this.sceneStart, dt);
      requestAnimationFrame(this.loop);
    } else {
      drawNight(this.ctx, this.stars, w, h, now, this.mode === 'rest' && !this.showing);
      // The quiet screens barely move: draw them a few times a second, to spare the battery.
      setTimeout(() => requestAnimationFrame(this.loop), this.mode === 'sleep' ? 1000 : 150);
    }
  };

  private onDown = (e: PointerEvent): void => {
    this.sounds.unlock();
    if (this.mode === 'play' && !this.showing) this.scene?.tap?.(e.clientX, e.clientY, performance.now() / 1000 - this.sceneStart);
  };

  private onMove = (e: PointerEvent): void => {
    if (!e.buttons || this.mode !== 'play' || this.showing) return;
    this.scene?.move?.(e.clientX, e.clientY, performance.now() / 1000 - this.sceneStart);
  };
}
