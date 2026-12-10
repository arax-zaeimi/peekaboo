// Drawing helpers shared by the baby-screen scenes. Everything is drawn in code or
// with the device's own emoji font: no image files are shipped or downloaded.
import type { StageId } from '../../shared/protocol.js';
import type { Sounds } from './sounds.js';

export type C2D = CanvasRenderingContext2D;
export interface SceneApi { sounds: Sounds }

/** Scenes keep their own state on `this`, hence the open index signature. */
export interface Scene {
  id: string;
  name: string;
  stages: StageId[];
  start?(api: SceneApi): void;
  frame(c: C2D, w: number, h: number, t: number, dt: number): void;
  tap?(x: number, y: number, t: number): void;
  /** Finger dragging across the screen (painting scenes). */
  move?(x: number, y: number, t: number): void;
  [state: string]: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export const TAU = Math.PI * 2;
export const FONT = '"Nunito", "Segoe UI", system-ui, sans-serif';
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Smooth 0→1→0 over a cycle, for gentle pulsing. */
export const breathe = (t: number, period: number) => 0.5 - 0.5 * Math.cos((t * TAU) / period);

/** Shuffled copy, so a collection is shown in a fresh order but without repeats. */
export function shuffled<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

export function bg(c: C2D, w: number, h: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
}

export function circle(c: C2D, x: number, y: number, r: number, fill?: string | null, stroke?: string, lw = 0): void {
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
}

export function ellipse(c: C2D, x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void {
  c.beginPath();
  c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

export function poly(c: C2D, pts: [number, number][], fill?: string, stroke?: string, lw = 0): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
}

export function roundRect(c: C2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath(); // drawn by hand: CanvasRenderingContext2D.roundRect needs Safari 16
  c.moveTo(x + k, y);
  c.arcTo(x + w, y, x + w, y + h, k);
  c.arcTo(x + w, y + h, x, y + h, k);
  c.arcTo(x, y + h, x, y, k);
  c.arcTo(x, y, x + w, y, k);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

export function star(c: C2D, x: number, y: number, r: number, fill: string, points = 5, inner = 0.45, rot = -Math.PI / 2): void {
  poly(c, Array.from({ length: points * 2 }, (_, i) => {
    const a = rot + (i * Math.PI) / points, rr = i % 2 ? r * inner : r;
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr] as [number, number];
  }), fill);
}

export function heart(c: C2D, x: number, y: number, s: number, fill: string): void {
  c.beginPath();
  c.moveTo(x, y + s);
  c.bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.6, y - s * 1.3, x, y - s * 0.45);
  c.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.1, x, y + s);
  c.fillStyle = fill;
  c.fill();
}

export function eye(c: C2D, x: number, y: number, r: number): void {
  circle(c, x, y, r, '#111');
  circle(c, x - r * 0.3, y - r * 0.3, r * 0.35, '#fff');
}

export function smile(c: C2D, x: number, y: number, r: number, color: string, lw: number): void {
  c.beginPath();
  c.arc(x, y, r, 0.15 * Math.PI, 0.85 * Math.PI);
  c.lineWidth = lw;
  c.lineCap = 'round';
  c.strokeStyle = color;
  c.stroke();
}

export function label(c: C2D, text: string, x: number, y: number, size: number, color = '#111', weight = 800): void {
  c.font = `${weight} ${size}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, x, y);
}

/** Draws an emoji with the device's colour emoji font, centred on x,y, about `size` tall. */
export function emoji(c: C2D, ch: string, x: number, y: number, size: number, alpha = 1): void {
  c.save();
  c.globalAlpha = alpha;
  c.font = `${Math.round(size)}px ${EMOJI_FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#000';
  c.fillText(ch, x, y + size * 0.06);
  c.restore();
}

// ---------- particles ----------
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; r: number }

export const BRIGHT = ['#ff4d4d', '#ffb800', '#2ec4b6', '#3a86ff', '#8338ec', '#ff66c4', '#4caf50'] as const;

export function burst(list: Particle[], x: number, y: number, color: string, n = 36, speed = 260): void {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), v = rand(speed * 0.3, speed);
    list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color, r: rand(4, 9) });
  }
}

export function stepParticles(c: C2D, list: Particle[], dt: number, gravity = 160): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]!;
    p.vy += gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 0.8;
    if (p.life <= 0) { list.splice(i, 1); continue; }
    c.globalAlpha = p.life;
    circle(c, p.x, p.y, p.r, p.color);
  }
  c.globalAlpha = 1;
}

/** A spring-in scale for things that appear: overshoots a little, then settles. */
export function pop(t: number, dur = 0.6): number {
  if (t <= 0) return 0;
  if (t >= dur) return 1;
  const k = t / dur;
  return 1 + Math.sin(k * Math.PI) * 0.15 - (1 - k) * (1 - k) * 1;
}
