// Scenes made from real wooden toys.
import { circle, ellipse, roundRect, TAU, type C2D, type Scene, type SceneApi } from '../draw.js';

const WOOD = '#e8c497';
const WOOD_DARK = '#c99a66';
const SHELL = '#ec5a6a';
const INK = '#151515';

/** Steps down the ramp, seconds per step, and the pauses around the walk. */
const STEPS = 14;
const STEP_SEC = 0.55;
const REST_SEC = 1.4;
const LIFT_SEC = 1.8;

const smooth = (u: number) => u * u * (3 - 2 * u);

/**
 * A flat wooden ladybug, painted red with black spots, standing on two black legs. `swing` is
 * how far the legs are swung (-1 to 1). Drawn with its feet at (0, 0), facing left, `b` long.
 */
function ladybug(c: C2D, b: number, swing: number): void {
  const legH = b * 0.17, top = -legH;
  // Legs: two black posts with flat feet, swinging like a walking toy's.
  for (const [lx, dir] of [[-0.1, 1], [0.22, -1]] as const) {
    c.save();
    c.translate(b * lx, top);
    c.rotate(swing * dir * 0.32);
    roundRect(c, -b * 0.035, 0, b * 0.07, legH * 0.85, b * 0.02, INK);
    roundRect(c, -b * 0.13, legH * 0.78, b * 0.26, b * 0.07, b * 0.03, INK);
    c.restore();
  }
  c.save();
  c.translate(0, top);
  // The wooden cut-out: a dome, the head, and a bump for the antenna.
  c.fillStyle = WOOD;
  c.beginPath(); c.ellipse(b * 0.06, 0, b * 0.5, b * 0.56, 0, Math.PI, TAU); c.closePath(); c.fill();
  circle(c, -b * 0.31, -b * 0.18, b * 0.23, WOOD);
  circle(c, -b * 0.32, -b * 0.38, b * 0.12, WOOD);
  c.fillStyle = WOOD; c.fillRect(-b * 0.4, -b * 0.03, b * 0.96, b * 0.03);
  // Edge of the wood, a little darker.
  c.strokeStyle = WOOD_DARK; c.lineWidth = Math.max(1, b * 0.008);
  c.beginPath(); c.ellipse(b * 0.06, 0, b * 0.5, b * 0.56, 0, Math.PI, TAU); c.stroke();
  // Painted shell, head and spots.
  c.fillStyle = SHELL;
  c.beginPath(); c.ellipse(b * 0.08, -b * 0.03, b * 0.44, b * 0.49, 0, Math.PI, TAU); c.closePath(); c.fill();
  circle(c, -b * 0.3, -b * 0.17, b * 0.19, INK);
  for (const [x, y, r] of [[-0.06, -0.4, 0.075], [0.2, -0.38, 0.075], [0.4, -0.18, 0.07], [0.06, -0.22, 0.08], [-0.1, -0.08, 0.065], [0.17, -0.08, 0.065], [0.34, -0.06, 0.055]] as const) {
    circle(c, b * x, b * y, b * r, INK);
  }
  circle(c, -b * 0.41, -b * 0.21, b * 0.025, '#fff');
  // Antenna
  c.strokeStyle = INK; c.lineWidth = b * 0.022; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-b * 0.3, -b * 0.34); c.quadraticCurveTo(-b * 0.3, -b * 0.42, -b * 0.36, -b * 0.45); c.stroke();
  circle(c, -b * 0.37, -b * 0.45, b * 0.03, INK);
  c.restore();
}

export const TOYS: Scene[] = [
  {
    // A wooden ramp walker: the ladybug ticks down the slope one step at a time, then a hand
    // lifts it back to the top and it starts again.
    id: 'ladybug', name: 'Ladybug walk', stages: ['contrast', 'peekaboo', 'words', 'play'],
    start(api: SceneApi) {
      this.api = api;
      this.mode = 'walk'; // walk → rest → lift → walk
      this.s = 0; // steps taken, with the fraction of the current one
      this.wait = 0;
      this.wiggle = 0;
      this.n = 0;
      this.dots = Array.from({ length: 160 }, () => [Math.random(), Math.random(), Math.random()]);
      this.at = { x: -1e4, y: -1e4, r: 0 };
    },
    /** A wooden click: a short bright tick with a hollow knock under it. Feet alternate tick and tock. */
    click(left: boolean) {
      const s = this.api.sounds;
      s.tone(left ? 2100 : 1750, { dur: 0.035, type: 'triangle', gain: 0.2, attack: 0.002 });
      s.tone(left ? 760 : 640, { dur: 0.07, gain: 0.14, attack: 0.002 });
    },
    tap(x: number, y: number) {
      const a = this.at;
      if (Math.hypot(x - a.x, y - a.y) > a.r) return;
      this.wiggle = 0.7;
      this.api.sounds.chime(this.n++);
      if (this.mode === 'rest') this.wait = 0; // off it goes again
    },
    frame(c: C2D, w: number, h: number, _t: number, dt: number) {
      // Room: a soft wall and the sofa's speckled fabric.
      c.fillStyle = '#f6efe5'; c.fillRect(0, 0, w, h);
      const floor = h * (w > h ? 0.66 : 0.6);
      c.fillStyle = '#e5dccd'; c.fillRect(0, floor, w, h - floor);
      for (const [x, y, k] of this.dots as [number, number, number][]) {
        c.fillStyle = k > 0.5 ? '#d2c6b3' : '#efe7da';
        c.fillRect(x * w, floor + y * (h - floor), 2, 2);
      }

      // The ramp, rising to the right onto a white stand.
      // Upright phones are narrow: the ramp fills more of the width and the ladybug is larger.
      const tall = h > w;
      const x0 = w * (tall ? 0.03 : 0.07), x1 = w * (tall ? 0.9 : 0.84);
      const len = x1 - x0;
      const ang = 0.13;
      const y0 = floor + h * 0.05;
      const th = Math.max(8, len * 0.04);
      const b = Math.min(len * (tall ? 0.42 : 0.3), h * 0.42);
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const world = (dx: number, dy: number) => ({ x: x0 + dx * cos + dy * sin, y: y0 - dx * sin + dy * cos });
      const end = world(len, 0);
      // Stand: a post to the floor and a cap over the ramp's end.
      const post = Math.max(10, len * 0.03);
      roundRect(c, end.x - post * 0.2, end.y - th * 1.4, post, y0 + th - (end.y - th * 1.4), post * 0.25, '#ffffff');
      c.strokeStyle = '#d9d6de'; c.lineWidth = 1; c.strokeRect(end.x - post * 0.2, end.y - th * 1.4, post, y0 + th - (end.y - th * 1.4));
      ellipse(c, x0 + len * 0.45, y0 + th * 1.2, len * 0.5, th * 0.5, 'rgba(0,0,0,0.06)');

      c.save();
      c.translate(x0, y0);
      c.rotate(-ang);
      roundRect(c, 0, -th, len, th, th * 0.2, WOOD);
      c.fillStyle = WOOD_DARK; c.fillRect(0, -th, len, th * 0.18);
      c.strokeStyle = 'rgba(160,110,60,0.25)'; c.lineWidth = 1;
      for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(len * 0.04, -th + (th * i) / 4); c.lineTo(len * 0.96, -th + (th * i) / 4); c.stroke(); }
      // White cap over the top end.
      roundRect(c, len - len * 0.11, -th * 1.45, len * 0.13, th * 0.5, th * 0.2, '#ffffff');

      // Where the ladybug is, along the ramp (from near the top to near the bottom).
      let along: number, lift = 0, swing = 0;
      const top = len * 0.8, bottom = len * 0.2;
      if (this.mode === 'walk') {
        const before = Math.floor(this.s);
        this.s += dt / STEP_SEC;
        if (Math.floor(this.s) > before && before < STEPS) this.click(before % 2 === 0);
        if (this.s >= STEPS) { this.s = STEPS; this.mode = 'rest'; this.wait = REST_SEC; }
        const k = Math.floor(this.s), f = this.s - k;
        // Each step: still at first, then a quick move forward, like a toy rocking onto its other foot.
        along = top - (top - bottom) * Math.min(1, (k + smooth(f)) / STEPS);
        swing = Math.sin(f * Math.PI) * (k % 2 ? 1 : -1);
      } else if (this.mode === 'rest') {
        along = bottom;
        this.wait -= dt;
        if (this.wait <= 0) { this.mode = 'lift'; this.wait = 0; }
      } else {
        this.wait += dt / LIFT_SEC;
        const u = smooth(Math.min(1, this.wait));
        along = bottom + (top - bottom) * u;
        lift = Math.sin(u * Math.PI) * b * 0.9;
        swing = Math.sin(this.wait * 14) * 0.25; // legs dangle while it's carried
        if (this.wait >= 1) { this.mode = 'walk'; this.s = 0; }
      }
      this.wiggle = Math.max(0, this.wiggle - dt);
      const rock = swing * 0.05 + Math.sin(this.wiggle * 30) * this.wiggle * 0.25;
      c.save();
      c.translate(along, -th - lift);
      c.rotate(rock);
      ladybug(c, b, swing);
      c.restore();
      c.restore();

      const centre = world(along, -th - lift - b * 0.4);
      this.at = { x: centre.x, y: centre.y, r: b * 0.6 };
    },
  },
];
