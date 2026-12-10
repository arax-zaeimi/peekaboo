// The original scenes, kept as they were loved: high contrast for newborns, peekaboo, sparkles and more.
import { BRIGHT, burst, circle, label, pick, poly, rand, stepParticles, TAU, type C2D, type Scene, type SceneApi } from '../draw.js';
import { DRAWN } from '../drawn.js';

export const CLASSIC: Scene[] = [
  {
    id: 'rings', name: 'Bullseye', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      const max = Math.hypot(w, h) / 2;
      const band = Math.min(w, h) / 10 * (1 + 0.12 * Math.sin(t * TAU / 8));
      for (let r = Math.ceil(max / band) * band, i = 0; r > 0; r -= band, i++) {
        circle(c, w / 2, h / 2, r, Math.round(r / band) % 2 ? '#000' : '#fff');
      }
    },
  },
  {
    id: 'checker', name: 'Checkerboard', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      const s = Math.min(w, h) / 4;
      const off = (t * 8) % (s * 2);
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#000';
      for (let y = -2; y * s < h + s; y++) for (let x = -2; x * s < w + s; x++) {
        if ((x + y) % 2 === 0) c.fillRect(x * s + off, y * s + off, s, s);
      }
    },
  },
  {
    id: 'face', name: 'Face', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      const s = Math.min(w, h) * 0.8, x = w / 2, y = h / 2;
      c.save(); c.translate(x, y); c.rotate(Math.sin(t * TAU / 10) * 0.08);
      c.beginPath(); c.ellipse(0, 0, s * 0.4, s * 0.48, 0, 0, TAU);
      c.lineWidth = s * 0.04; c.strokeStyle = '#000'; c.stroke();
      const blink = (t % 5) < 0.18;
      for (const d of [-1, 1]) {
        if (blink) { c.fillStyle = '#000'; c.fillRect(d * s * 0.15 - s * 0.08, -s * 0.1, s * 0.16, s * 0.03); }
        else { circle(c, d * s * 0.15, -s * 0.1, s * 0.08, '#000'); circle(c, d * s * 0.15 - s * 0.025, -s * 0.125, s * 0.025, '#fff'); }
      }
      c.beginPath(); c.arc(0, s * 0.08, s * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
      c.lineWidth = s * 0.04; c.lineCap = 'round'; c.stroke();
      c.restore();
    },
  },
  {
    id: 'stripes', name: 'Stripes', stages: ['newborn'],
    frame(c: C2D, w: number, h: number, t: number) {
      const s = Math.max(60, w / 8);
      const off = (t * 20) % (s * 2);
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#000';
      for (let x = -s * 2 + off; x < w; x += s * 2) c.fillRect(x, 0, s, h);
    },
  },
  {
    id: 'redball', name: 'Red ball', stages: ['contrast', 'peekaboo'],
    frame(c: C2D, w: number, h: number, t: number) {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#000'; c.fillRect(0, h * 0.82, w, h * 0.18);
      const r = Math.min(w, h) * 0.16;
      const x = w / 2 + Math.sin(t * TAU / 12) * (w / 2 - r * 1.4);
      const y = h * 0.82 - r - Math.abs(Math.sin(t * TAU / 4)) * h * 0.08;
      circle(c, x, y, r, '#e10600', '#000', r * 0.12);
      circle(c, x - r * 0.35, y - r * 0.35, r * 0.2, '#fff');
    },
  },
  {
    id: 'bigshapes', name: 'Black, white and red', stages: ['contrast'],
    start(api: SceneApi) { this.api = api; this.i = -1; this.next = 0; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) { this.i++; this.born = t; this.next = t + 5; this.api.sounds.chime(this.i); }
      const kind = this.i % 4, color = this.i % 2 ? '#e10600' : '#000';
      const grow = Math.min(1, (t - this.born) / 1.5);
      const s = Math.min(w, h) * 0.32 * (0.6 + 0.4 * grow);
      const x = w / 2, y = h / 2;
      const bg = this.i % 3 === 2 ? '#000' : '#fff';
      const fill = bg === '#000' ? (this.i % 2 ? '#e10600' : '#fff') : color;
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      if (kind === 0) circle(c, x, y, s, fill);
      if (kind === 1) { c.fillStyle = fill; c.fillRect(x - s, y - s, s * 2, s * 2); }
      if (kind === 2) poly(c, [[x, y - s], [x + s, y + s * 0.8], [x - s, y + s * 0.8]], fill);
      if (kind === 3) { circle(c, x, y, s, fill); circle(c, x, y, s * 0.55, bg); circle(c, x, y, s * 0.25, fill); }
    },
  },
  {
    id: 'peekaboo', name: 'Peekaboo', stages: ['peekaboo', 'words'],
    start(api: SceneApi) { this.api = api; this.cycle = 0; this.t0 = 0; this.a = 0; this.said = false; },
    tap(x: number, y: number, t: number) { if (((t - this.t0) % 6) < 2) this.t0 = t - 2; },
    frame(c: C2D, w: number, h: number, t: number) {
      const p = (t - this.t0) % 6;
      const cyc = Math.floor((t - this.t0) / 6);
      if (cyc !== this.cycle) { this.cycle = cyc; this.a = (this.a + 1) % DRAWN.length; this.said = false; }
      const an = DRAWN[this.a]!;
      c.fillStyle = an.bg; c.fillRect(0, 0, w, h);
      const s = Math.min(w, h) * 0.7;
      an.draw(c, w / 2, h / 2, s);
      let cover = 1;
      if (p >= 2 && p < 2.6) cover = 1 - (p - 2) / 0.6;
      else if (p >= 2.6 && p < 5) cover = 0;
      else if (p >= 5) cover = (p - 5);
      if (p >= 2.3 && !this.said) { this.said = true; this.api.sounds.say('Peekaboo!'); this.api.sounds.chime(this.a); }
      const bh = h * 0.9;
      c.fillStyle = BRIGHT[this.a % BRIGHT.length]!;
      const top = h * 0.05 + (1 - cover) * (h * 0.95);
      c.fillRect(w * 0.12, top, w * 0.76, bh);
      if (cover > 0.3) label(c, '?', w / 2, top + bh / 2, Math.min(w, h) * 0.3, '#fff');
    },
  },
  {
    id: 'fireworks', name: 'Tap sparkles', stages: ['peekaboo', 'words', 'play'],
    start(api: SceneApi) { this.api = api; this.ps = []; this.lastTap = -10; this.lastAuto = 0; this.n = 0; },
    tap(x: number, y: number, t: number) { this.lastTap = t; this.burst(x, y); },
    burst(x: number, y: number) { burst(this.ps, x, y, BRIGHT[this.n % BRIGHT.length]!); this.api.sounds.chime(this.n++); },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      c.fillStyle = '#10163a'; c.fillRect(0, 0, w, h);
      if (t - this.lastTap > 5 && t - this.lastAuto > 2.5) { this.lastAuto = t; this.burst(rand(w * 0.2, w * 0.8), rand(h * 0.2, h * 0.6)); }
      stepParticles(c, this.ps, dt);
    },
  },
  {
    id: 'aquarium', name: 'Aquarium', stages: ['peekaboo', 'words'],
    start() { this.fish = []; this.bub = []; },
    tap(x: number, y: number) { for (let i = 0; i < 6; i++) this.bub.push({ x: x + rand(-20, 20), y, r: rand(6, 16) }); },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5ec8f2'); g.addColorStop(1, '#0a6fb0');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = '#f2d38a'; c.fillRect(0, h * 0.9, w, h * 0.1);
      if (this.fish.length < 3 && Math.random() < dt) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        this.fish.push({ x: dir > 0 ? -150 : w + 150, y: rand(h * 0.2, h * 0.75), dir, v: rand(40, 80), s: rand(120, 220) });
      }
      if (Math.random() < dt * 2) this.bub.push({ x: rand(0, w), y: h * 0.9, r: rand(4, 10) });
      for (const b of this.bub) { b.y -= 60 * dt; circle(c, b.x + Math.sin(b.y / 30) * 6, b.y, b.r, 'rgba(255,255,255,.35)', '#fff', 2); }
      this.bub = this.bub.filter((b: { y: number }) => b.y > -20);
      for (const f of this.fish) {
        f.x += f.v * f.dir * dt;
        c.save(); c.translate(f.x, f.y + Math.sin(t + f.s) * 10); c.scale(f.dir, 1);
        DRAWN[3]!.draw(c, 0, 0, f.s); c.restore();
      }
      this.fish = this.fish.filter((f: { x: number }) => f.x > -200 && f.x < w + 200);
    },
  },
  {
    id: 'bubbles', name: 'Pop the bubbles', stages: ['words', 'play'],
    start(api: SceneApi) { this.api = api; this.b = []; this.ps = []; this.n = 0; },
    tap(x: number, y: number) {
      for (let i = this.b.length - 1; i >= 0; i--) {
        const b = this.b[i]!;
        const bx = b.dx ?? b.x;
        if (Math.hypot(bx - x, b.y - y) < b.r * 1.2) {
          this.b.splice(i, 1); burst(this.ps, bx, b.y, b.color, 20, 180);
          this.api.sounds.pop(); this.api.sounds.chime(this.n++); return;
        }
      }
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      c.fillStyle = '#fff5d6'; c.fillRect(0, 0, w, h);
      if (this.b.length < 7 && Math.random() < dt * 1.2) {
        const r = rand(50, 90) * Math.min(1.4, Math.min(w, h) / 600);
        this.b.push({ x: rand(r, w - r), y: h + r, r, v: rand(35, 70), color: pick(BRIGHT), ph: rand(0, TAU) });
      }
      for (const b of this.b) {
        b.y -= b.v * dt;
        const x = b.x + Math.sin(t + b.ph) * 15;
        circle(c, x, b.y, b.r, b.color + '55', b.color, 6);
        circle(c, x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.18, '#ffffffcc');
        b.dx = x; // drawn position, used for hit-testing taps
      }
      this.b = this.b.filter((b: { y: number; r: number }) => b.y > -b.r);
      stepParticles(c, this.ps, dt);
    },
  },
  {
    id: 'shapes', name: 'Shapes and colours', stages: ['play'],
    start(api: SceneApi) { this.api = api; this.next = 0; },
    tap(x: number, y: number, t: number) { this.next = t; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) {
        const colors: [string, string][] = [['red', '#e63946'], ['blue', '#3a86ff'], ['yellow', '#ffbe0b'], ['green', '#2a9d4f'], ['purple', '#8338ec'], ['orange', '#fb8500']];
        const shapes = ['circle', 'square', 'triangle', 'star', 'heart'];
        this.col = pick(colors); this.shape = pick(shapes); this.born = t; this.next = t + 7;
        this.api.sounds.say(`A ${this.col[0]} ${this.shape}`);
      }
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      const k = Math.min(1, (t - this.born) / 0.6);
      const s = Math.min(w, h * 0.8) * 0.3 * (0.7 + 0.3 * k);
      const x = w / 2, y = h * 0.42, f = this.col[1];
      if (this.shape === 'circle') circle(c, x, y, s, f);
      if (this.shape === 'square') { c.fillStyle = f; c.fillRect(x - s, y - s, s * 2, s * 2); }
      if (this.shape === 'triangle') poly(c, [[x, y - s * 1.1], [x + s * 1.1, y + s * 0.85], [x - s * 1.1, y + s * 0.85]], f);
      if (this.shape === 'star') poly(c, Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.45 : s * 1.1;
        return [x + Math.cos(a) * r, y + Math.sin(a) * r];
      }), f);
      if (this.shape === 'heart') {
        c.beginPath(); c.moveTo(x, y + s);
        c.bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.6, y - s * 1.3, x, y - s * 0.45);
        c.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.1, x, y + s);
        c.fillStyle = f; c.fill();
      }
      label(c, `${this.col[0]} ${this.shape}`, w / 2, h * 0.86, Math.min(w, h) * 0.09, '#222');
    },
  },
];
