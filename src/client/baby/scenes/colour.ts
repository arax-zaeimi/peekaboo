// Bold colour and cause-and-effect scenes (6 months and up): tap, and something happens.
import { ANIMALS } from '../items.js';
import {
  bg, BRIGHT, burst, circle, ellipse, emoji, eye, pick, poly, rand, roundRect, smile, star, stepParticles, TAU,
  type C2D, type Particle, type Scene, type SceneApi,
} from '../draw.js';
import { rubberDuck } from '../drawn.js';

const FARM = ANIMALS.filter((a) => ['Dog', 'Cat', 'Cow', 'Pig', 'Sheep', 'Duck', 'Chicken', 'Rabbit', 'Frog', 'Horse', 'Mouse', 'Bear'].includes(a.name));

export const COLOUR: Scene[] = [
  {
    id: 'balloons', name: 'Balloons', stages: ['peekaboo', 'words'],
    start(api: SceneApi) { this.api = api; this.b = []; this.ps = [] as Particle[]; this.n = 0; },
    tap(x: number, y: number) {
      for (let i = this.b.length - 1; i >= 0; i--) {
        const b = this.b[i]!;
        if (Math.hypot(b.dx - x, b.y - y) < b.r * 1.3) {
          this.b.splice(i, 1); burst(this.ps, b.dx, b.y, b.color, 28, 220);
          this.api.sounds.pop(); this.api.sounds.chime(this.n++); return;
        }
      }
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8fd3ff'); g.addColorStop(1, '#dff3ff');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      if (this.b.length < 6 && Math.random() < dt * 0.9) {
        const r = Math.min(w, h) * rand(0.07, 0.11);
        this.b.push({ x: rand(r, w - r), y: h + r * 2, r, v: rand(30, 55), color: pick(BRIGHT), ph: rand(0, TAU), dx: 0 });
      }
      for (const b of this.b) {
        b.y -= b.v * dt;
        b.dx = b.x + Math.sin(t * 0.8 + b.ph) * 20;
        c.strokeStyle = '#ffffffaa'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(b.dx, b.y + b.r * 1.15);
        c.quadraticCurveTo(b.dx + 12, b.y + b.r * 1.8, b.dx, b.y + b.r * 2.6); c.stroke();
        ellipse(c, b.dx, b.y, b.r, b.r * 1.18, b.color);
        poly(c, [[b.dx - b.r * 0.14, b.y + b.r * 1.25], [b.dx + b.r * 0.14, b.y + b.r * 1.25], [b.dx, b.y + b.r * 1.08]], b.color);
        ellipse(c, b.dx - b.r * 0.35, b.y - b.r * 0.45, b.r * 0.18, b.r * 0.28, '#ffffff88', -0.5);
      }
      this.b = this.b.filter((b: { y: number; r: number }) => b.y > -b.r * 3);
      stepParticles(c, this.ps, dt);
    },
  },
  {
    id: 'popup', name: 'Pop-up friends', stages: ['peekaboo', 'words'],
    start(api: SceneApi) {
      this.api = api;
      this.holes = [0, 1, 2].map((i) => ({ i, up: 0, target: 0, who: pick(FARM), until: 0 }));
      this.nextAuto = 1;
    },
    tap(x: number, y: number, t: number) {
      const hole = this.holes.reduce((a: { i: number }, b: { i: number }) => (Math.abs((b.i + 0.5) / 3 - x / this.w) < Math.abs((a.i + 0.5) / 3 - x / this.w) ? b : a));
      this.raise(hole, t);
    },
    raise(hole: { target: number; who: (typeof FARM)[number]; until: number }, t: number) {
      if (hole.target === 1) return;
      hole.who = pick(FARM); hole.target = 1; hole.until = t + 3;
      this.api.sounds.say(hole.who.says ?? hole.who.name);
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      this.w = w;
      bg(c, w, h, '#a7e3ff');
      ellipse(c, w * 0.2, h * 0.2, w * 0.1, h * 0.05, '#fff');
      ellipse(c, w * 0.7, h * 0.14, w * 0.12, h * 0.05, '#fff');
      c.fillStyle = '#5cc25a'; c.fillRect(0, h * 0.62, w, h * 0.38);
      if (t > this.nextAuto) { this.nextAuto = t + 4; this.raise(pick(this.holes), t); }
      const s = Math.min(w / 3.4, h * 0.36);
      for (const hole of this.holes) {
        if (t > hole.until) hole.target = 0;
        hole.up += (hole.target - hole.up) * Math.min(1, dt * 6);
        const x = (hole.i + 0.5) * (w / 3), base = h * 0.72;
        ellipse(c, x, base, s * 0.5, s * 0.14, '#3c2a1e');
        c.save();
        c.beginPath(); c.rect(x - s, 0, s * 2, base); c.clip();
        emoji(c, hole.who.emoji, x, base + s * 0.5 - hole.up * s * 0.95, s * 0.85);
        c.restore();
        ellipse(c, x, base + s * 0.06, s * 0.55, s * 0.12, '#4aa548');
      }
    },
  },
  {
    id: 'paint', name: 'Rainbow paint', stages: ['peekaboo', 'words', 'play'],
    start(api: SceneApi) { this.api = api; this.strokes = []; this.hue = 0; this.lastSound = 0; this.lastAuto = 0; this.autoX = 0; },
    tap(x: number, y: number, t: number) { this.add(x, y, t, true); },
    move(x: number, y: number, t: number) { this.add(x, y, t, false); },
    add(x: number, y: number, t: number, tap: boolean) {
      this.hue = (this.hue + 7) % 360;
      this.strokes.push({ x, y, hue: this.hue, born: t, r: tap ? 46 : 30 });
      this.lastTouch = t;
      if (t - this.lastSound > 0.18) { this.lastSound = t; this.api.sounds.chime(Math.floor(this.hue / 60)); }
    },
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, '#101425');
      // A gentle self-drawing ribbon when nobody is touching, so there is always something to see.
      if (!(t - (this.lastTouch ?? -10) < 4) && t - this.lastAuto > 0.05) {
        this.lastAuto = t; this.hue = (this.hue + 3) % 360;
        this.strokes.push({ x: w / 2 + Math.sin(t * 0.7) * w * 0.35, y: h / 2 + Math.sin(t * 1.1) * h * 0.3, hue: this.hue, born: t, r: 26 });
      }
      this.strokes = this.strokes.filter((s: { born: number }) => t - s.born < 6);
      for (const s of this.strokes) {
        const a = 1 - (t - s.born) / 6;
        c.globalAlpha = a;
        circle(c, s.x, s.y, s.r * (0.6 + 0.4 * a), `hsl(${s.hue} 90% 60%)`);
      }
      c.globalAlpha = 1;
    },
  },
  {
    id: 'nightsky', name: 'Starry night', stages: ['peekaboo', 'words'],
    start(api: SceneApi) {
      this.api = api; this.stars = []; this.n = 0; this.shoot = null; this.nextShoot = 6;
      this.bgStars = Array.from({ length: 70 }, () => [Math.random(), Math.random(), Math.random()]);
    },
    tap(x: number, y: number, t: number) {
      this.stars.push({ x, y, born: t, color: pick(['#ffe066', '#ffffff', '#ffb3c6', '#a0e7ff']), r: rand(26, 44) });
      if (this.stars.length > 30) this.stars.shift();
      this.api.sounds.chime(this.n++);
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b1033'); g.addColorStop(1, '#2a1f5c');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (const [x, y, p] of this.bgStars) { c.globalAlpha = 0.3 + 0.3 * Math.sin(t + p * 9); circle(c, x * w, y * h * 0.8, 1.6, '#fff'); }
      c.globalAlpha = 1;
      const m = Math.min(w, h) * 0.11;
      circle(c, w * 0.82, h * 0.2, m, '#fff3b0');
      circle(c, w * 0.82 + m * 0.4, h * 0.2 - m * 0.25, m * 0.85, '#1a1646');
      if (t > this.nextShoot) { this.nextShoot = t + rand(5, 9); this.shoot = { x: rand(0, w * 0.5), y: rand(0, h * 0.3), born: t }; }
      if (this.shoot) {
        const k = (t - this.shoot.born) / 1.4;
        if (k > 1) this.shoot = null;
        else {
          const x = this.shoot.x + k * w * 0.5, y = this.shoot.y + k * h * 0.3;
          c.strokeStyle = `rgba(255,255,255,${1 - k})`; c.lineWidth = 3;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x - w * 0.08, y - h * 0.05); c.stroke();
        }
      }
      for (const s of this.stars) {
        const k = Math.min(1, (t - s.born) / 0.5);
        star(c, s.x, s.y, s.r * k * (0.9 + 0.1 * Math.sin(t * 2 + s.x)), s.color, 5, 0.45, -Math.PI / 2 + Math.sin(t + s.y) * 0.1);
      }
    },
  },
  {
    id: 'ducks', name: 'Bath ducks', stages: ['peekaboo', 'words'],
    start(api: SceneApi) {
      this.api = api;
      this.ducks = ['#ffd21f', '#ffd21f', '#ff8fb1', '#7fd6ff'].map((col, i) => ({ col, x: 0.2 + i * 0.2, v: rand(-0.03, 0.03), jump: 0, ph: i }));
      this.bub = [];
    },
    tap(x: number, y: number, t: number) {
      let best = this.ducks[0], d = Infinity;
      for (const k of this.ducks) { const dd = Math.abs(k.x * this.w - x); if (dd < d) { d = dd; best = k; } }
      best.jump = t;
      this.api.sounds.tone(1200, { dur: 0.12, gain: 0.15, type: 'square' });
      this.api.sounds.tone(900, { at: 0.12, dur: 0.15, gain: 0.12, type: 'square' });
      for (let i = 0; i < 6; i++) this.bub.push({ x: x + rand(-40, 40), y, r: rand(6, 16) });
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      this.w = w;
      bg(c, w, h, '#fdf3f7');
      c.fillStyle = '#e8eef8';
      for (let y = 0; y < h * 0.55; y += 60) for (let x = (y / 60) % 2 ? 30 : 0; x < w; x += 60) c.fillRect(x + 2, y + 2, 56, 56);
      const water = h * 0.55;
      const s = Math.min(w / 5, h * 0.25);
      for (const d of this.ducks) {
        d.x += d.v * dt; if (d.x < 0.1 || d.x > 0.9) d.v = -d.v;
        const jump = Math.max(0, 1 - (t - d.jump) / 0.6);
        const y = water - s * 0.1 + Math.sin(t * 2 + d.ph) * 6 - Math.sin(jump * Math.PI) * s * 0.5;
        c.save(); c.translate(d.x * w, y); c.scale(d.v < 0 ? -1 : 1, 1); rubberDuck(c, 0, 0, s, d.col); c.restore();
      }
      c.fillStyle = '#6cc7f0cc';
      c.beginPath(); c.moveTo(0, water);
      for (let x = 0; x <= w; x += 12) c.lineTo(x, water + Math.sin(x / 60 + t * 2) * 8);
      c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();
      for (const b of this.bub) { b.y -= 50 * dt; circle(c, b.x, b.y, b.r, 'rgba(255,255,255,.5)', '#fff', 2); }
      this.bub = this.bub.filter((b: { y: number }) => b.y > -20);
      if (Math.random() < dt * 1.5) this.bub.push({ x: rand(0, w), y: water + 10, r: rand(5, 12) });
    },
  },
  {
    id: 'xylophone', name: 'Xylophone', stages: ['peekaboo', 'words', 'play'],
    start(api: SceneApi) { this.api = api; this.hit = new Map(); this.nextAuto = 0; this.auto = 0; this.lastTap = -10; },
    keys: ['#e63946', '#fb8500', '#ffbe0b', '#2a9d4f', '#3a86ff', '#5e4fe0', '#c04de0', '#ff66c4'],
    notes: [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5],
    play(i: number, t: number) {
      this.hit.set(i, t);
      this.api.sounds.tone(this.notes[i], { dur: 1.1, gain: 0.2, type: 'triangle' });
    },
    tap(x: number, y: number, t: number) { this.lastTap = t; this.play(Math.min(7, Math.max(0, Math.floor((x / this.w) * 8))), t); },
    frame(c: C2D, w: number, h: number, t: number) {
      this.w = w;
      bg(c, w, h, '#fff8e8');
      // Plays a little tune by itself when nobody is tapping.
      if (t - this.lastTap > 6 && t > this.nextAuto) {
        const tune = [0, 2, 4, 7, 4, 2, 0, 4];
        this.play(tune[this.auto++ % tune.length]!, t); this.nextAuto = t + 0.7;
      }
      const kw = w / 8;
      for (let i = 0; i < 8; i++) {
        const since = t - (this.hit.get(i) ?? -10);
        const bounce = Math.max(0, 1 - since / 0.35);
        const kh = h * (0.75 - i * 0.04);
        const x = i * kw + kw * 0.12, y = (h - kh) / 2 + bounce * 14;
        roundRect(c, x, y, kw * 0.76, kh, 18, this.keys[i]!);
        circle(c, x + kw * 0.38, y + kh * 0.12, kw * 0.07, '#ffffffaa');
        circle(c, x + kw * 0.38, y + kh * 0.88, kw * 0.07, '#ffffffaa');
        if (bounce > 0) { c.globalAlpha = bounce; star(c, x + kw * 0.38, y - 30, 18, this.keys[i]!); c.globalAlpha = 1; }
      }
    },
  },
  {
    id: 'bouncy', name: 'Bouncy balls', stages: ['peekaboo', 'words'],
    start(api: SceneApi) { this.api = api; this.balls = []; this.n = 0; },
    tap(x: number, y: number) {
      let hit = false;
      for (const b of this.balls) {
        if (Math.hypot(b.x - x, b.y - y) < b.r * 1.6) { b.vy = -rand(700, 950); b.vx += (b.x - x) * 4; hit = true; }
      }
      if (!hit && this.balls.length < 9) this.balls.push({ x, y, vx: rand(-200, 200), vy: -500, r: rand(36, 60), color: pick(BRIGHT) });
      this.api.sounds.chime(this.n++);
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      bg(c, w, h, '#f3f0ff');
      c.fillStyle = '#d9d2ff'; c.fillRect(0, h * 0.9, w, h * 0.1);
      if (this.balls.length < 3) this.balls.push({ x: rand(w * 0.2, w * 0.8), y: -60, vx: rand(-120, 120), vy: 0, r: rand(40, 60), color: pick(BRIGHT) });
      for (const b of this.balls) {
        b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        const floor = h * 0.9 - b.r;
        if (b.y > floor) { b.y = floor; if (b.vy > 120) this.api.sounds.tone(180 + b.r * 2, { dur: 0.12, gain: 0.08 }); b.vy = -b.vy * 0.78; b.vx *= 0.96; }
        if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
        if (b.x > w - b.r) { b.x = w - b.r; b.vx = -Math.abs(b.vx); }
        const squash = b.y >= floor - 1 ? 0.85 : 1;
        ellipse(c, b.x, h * 0.9 + 6, b.r * 0.8, b.r * 0.15, '#0000001a');
        ellipse(c, b.x, b.y + b.r * (1 - squash), b.r / squash, b.r * squash, b.color);
        circle(c, b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.2, '#ffffff88');
      }
      if (this.balls.length > 9) this.balls.shift();
    },
  },
  {
    id: 'smiley', name: 'Happy faces', stages: ['peekaboo'],
    start(api: SceneApi) { this.api = api; this.i = 0; this.next = 0; this.wink = -10; },
    faces: [['#ffd166', '#ef476f'], ['#8ecae6', '#023047'], ['#b5e48c', '#1e6091'], ['#ffafcc', '#6a4c93'], ['#ffb703', '#9d0208']],
    tap(x: number, y: number, t: number) { this.wink = t; this.api.sounds.say(pick(['Hello!', 'Peekaboo!', 'Hi there!', 'Boo!'])); },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) { this.i = (this.i + 1) % this.faces.length; this.next = t + 9; this.born = t; }
      const [skin, bgc] = this.faces[this.i]!;
      bg(c, w, h, bgc);
      const s = Math.min(w, h) * 0.38 * Math.min(1, 0.6 + (t - this.born) * 0.8);
      const x = w / 2, y = h / 2 + Math.sin(t * 1.5) * 8;
      c.save(); c.translate(x, y); c.rotate(Math.sin(t * 0.9) * 0.1);
      circle(c, 0, 0, s, skin);
      const blink = (t % 4) < 0.15 || t - this.wink < 0.4;
      for (const d of [-1, 1]) {
        if (blink) { c.fillStyle = '#222'; c.fillRect(d * s * 0.35 - s * 0.12, -s * 0.2, s * 0.24, s * 0.05); }
        else eye(c, d * s * 0.35, -s * 0.18, s * 0.11);
      }
      circle(c, -s * 0.55, s * 0.15, s * 0.1, '#ff8fa3aa'); circle(c, s * 0.55, s * 0.15, s * 0.1, '#ff8fa3aa');
      const open = t - this.wink < 0.8;
      if (open) ellipse(c, 0, s * 0.3, s * 0.22, s * 0.18, '#7a1f2b');
      else smile(c, 0, s * 0.1, s * 0.38, '#222', s * 0.07);
      c.restore();
    },
  },
];
