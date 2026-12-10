// Words, numbers, letters and colours (12 months to 3 years). Big pictures, one at a time,
// with the name said slowly. Tapping moves on, so toddlers feel in control.
import type { StageId } from '../../../shared/protocol.js';
import { ABC, ANIMALS, COLOR_HEX, COLORED, FOOD, HOME, SKY, VEHICLES, type ColorName, type Item } from '../items.js';
import {
  bg, burst, circle, ellipse, emoji, label, pick, pop, poly, roundRect, shuffled, smile, star, stepParticles,
  type C2D, type Particle, type Scene, type SceneApi,
} from '../draw.js';

/** Dark text on light backgrounds, white on dark ones. */
function ink(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum < 120 ? '#ffffff' : '#1d1b2e';
}

/** One picture at a time from a collection, named aloud, in a fresh order each round. */
function naming(id: string, name: string, stages: StageId[], items: Item[], seconds = 7): Scene {
  return {
    id, name, stages,
    start(api: SceneApi) { this.api = api; this.queue = []; this.next = 0; this.item = null; },
    tap(x: number, y: number, t: number) { if (t - this.born > 1.2) this.next = t; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) {
        if (!this.queue.length) this.queue = shuffled(items);
        this.item = this.queue.pop(); this.born = t; this.next = t + seconds;
        this.api.sounds.say(this.item.says ? `${this.item.name}. ${this.item.says}` : this.item.name);
      }
      const it: Item = this.item;
      bg(c, w, h, it.bg);
      const k = pop(t - this.born, 0.7);
      const s = Math.min(w, h * 0.78) * 0.55 * k;
      const wob = Math.sin((t - this.born) * 2.2) * 0.05;
      c.save(); c.translate(w / 2, h * 0.42); c.rotate(wob);
      emoji(c, it.emoji, 0, 0, s);
      c.restore();
      label(c, it.name, w / 2, h * 0.86, Math.min(w * 0.11, h * 0.1), ink(it.bg));
    },
  };
}

const FARM_ANIMALS = ANIMALS.filter((a) => ['Cow', 'Pig', 'Sheep', 'Horse', 'Duck', 'Chicken', 'Goat', 'Dog', 'Cat', 'Turkey', 'Rabbit', 'Mouse'].includes(a.name));
const COUNTABLE = ['🍎', '🐤', '⭐', '🎈', '🐟', '🍓', '🚗', '🌼', '🐞', '🧁'];
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const COLOR_WORDS = Object.keys(COLOR_HEX).filter((k) => k !== 'black' && k !== 'white') as ColorName[];

export const LEARN: Scene[] = [
  naming('animals', 'Animal names', ['words', 'play'], ANIMALS),
  naming('vehicles', 'Things that go', ['words', 'play'], VEHICLES),
  naming('food', 'Yummy food', ['words', 'play'], FOOD),
  naming('home', 'Around the house', ['words', 'play'], HOME),
  naming('sky', 'Sun, moon and weather', ['words', 'play'], SKY, 8),
  {
    id: 'barn', name: 'Old barn', stages: ['words'],
    start(api: SceneApi) { this.api = api; this.open = 0; this.target = 0; this.who = pick(FARM_ANIMALS); this.next = 2; },
    tap(x: number, y: number, t: number) { this.toggle(t); },
    toggle(t: number) {
      if (this.target === 1) { this.target = 0; this.next = t + 2.5; return; }
      this.who = pick(FARM_ANIMALS); this.target = 1; this.next = t + 5;
      this.api.sounds.say(`It's a ${this.who.name.toLowerCase()}! ${this.who.says}`);
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      if (t >= this.next) this.toggle(t);
      this.open += (this.target - this.open) * Math.min(1, dt * 4);
      bg(c, w, h, '#a8e0ff');
      c.fillStyle = '#7ccf62'; c.fillRect(0, h * 0.78, w, h * 0.22);
      const bw = Math.min(w * 0.6, h * 0.75), bh = bw * 0.85, x = w / 2 - bw / 2, y = h * 0.78 - bh;
      poly(c, [[x - bw * 0.06, y + bh * 0.3], [w / 2, y - bh * 0.2], [x + bw * 1.06, y + bh * 0.3]], '#8c2f2f');
      c.fillStyle = '#c0392b'; c.fillRect(x, y + bh * 0.28, bw, bh * 0.72);
      const dx = x + bw * 0.25, dy = y + bh * 0.45, dw = bw * 0.5, dh = bh * 0.55;
      c.fillStyle = '#3b1d14'; c.fillRect(dx, dy, dw, dh);
      emoji(c, this.who.emoji, w / 2, dy + dh * 0.55, dh * 0.75, Math.min(1, this.open * 1.5));
      const half = (dw / 2) * (1 - this.open * 0.92);
      for (const side of [0, 1]) {
        const lx = side ? dx + dw - half : dx;
        c.fillStyle = '#f4f1e8'; c.fillRect(lx, dy, half, dh);
        c.strokeStyle = '#c0392b'; c.lineWidth = Math.max(3, bw * 0.015);
        c.beginPath(); c.moveTo(lx, dy); c.lineTo(lx + half, dy + dh); c.moveTo(lx + half, dy); c.lineTo(lx, dy + dh); c.stroke();
        c.strokeRect(lx, dy, half, dh);
      }
    },
  },
  {
    id: 'faceparts', name: 'Where is my nose?', stages: ['words', 'play'],
    start(api: SceneApi) { this.api = api; this.i = -1; this.next = 0; },
    parts: [['eyes', 'Eyes. Blink blink!'], ['nose', 'Nose. Sniff sniff!'], ['mouth', 'Mouth. Mmm!'], ['ears', 'Ears. Listen!'], ['hair', 'Hair. Brush brush!'], ['cheeks', 'Cheeks. So rosy!']],
    tap(x: number, y: number, t: number) { this.next = t; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) { this.i = (this.i + 1) % this.parts.length; this.born = t; this.next = t + 6; this.api.sounds.say(this.parts[this.i][1]); }
      const part = this.parts[this.i][0] as string;
      bg(c, w, h, '#fff4e6');
      const s = Math.min(w, h * 0.8) * 0.33, x = w / 2, y = h * 0.44;
      const glow = 0.5 + 0.5 * Math.sin((t - this.born) * 5);
      const hl = (on: boolean) => (on ? `rgba(255, 196, 0, ${0.35 + 0.4 * glow})` : null);
      const hi = (on: boolean, fx: () => void) => { if (on) { c.save(); c.shadowColor = '#ffb703'; c.shadowBlur = 30 * glow; fx(); c.restore(); } else fx(); };
      hi(part === 'hair', () => ellipse(c, x, y - s * 0.55, s * 0.95, s * 0.55, '#6b3e26'));
      hi(part === 'ears', () => { circle(c, x - s * 0.98, y, s * 0.2, '#f1c27d'); circle(c, x + s * 0.98, y, s * 0.2, '#f1c27d'); });
      circle(c, x, y, s, '#f6d0a0');
      if (part === 'hair') { const g = hl(true)!; ellipse(c, x, y - s * 0.6, s * 0.9, s * 0.45, g); }
      for (const d of [-1, 1]) {
        hi(part === 'eyes', () => { circle(c, x + d * s * 0.38, y - s * 0.12, s * 0.17, '#fff'); circle(c, x + d * s * 0.38, y - s * 0.1, s * 0.09, '#3a2a1a'); });
        hi(part === 'cheeks', () => circle(c, x + d * s * 0.6, y + s * 0.28, s * 0.13, part === 'cheeks' ? '#ff7096' : '#ffb3c1'));
      }
      hi(part === 'nose', () => ellipse(c, x, y + s * 0.12, s * 0.11, s * 0.09, '#e8a874'));
      hi(part === 'mouth', () => smile(c, x, y + s * 0.2, s * 0.32, '#c0392b', s * 0.08));
      if (part === 'ears') { const g = hl(true)!; circle(c, x - s * 0.98, y, s * 0.22, g); circle(c, x + s * 0.98, y, s * 0.22, g); }
      label(c, part[0]!.toUpperCase() + part.slice(1), w / 2, h * 0.88, Math.min(w * 0.11, h * 0.1), '#3a2a1a');
    },
  },
  {
    id: 'colours', name: 'Colours', stages: ['words', 'play'],
    start(api: SceneApi) { this.api = api; this.queue = []; this.next = 0; },
    tap(x: number, y: number, t: number) { if (t - this.born > 1.2) this.next = t; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) {
        if (!this.queue.length) this.queue = shuffled(COLOR_WORDS);
        this.col = this.queue.pop(); this.born = t; this.next = t + 8;
        this.things = shuffled(COLORED.filter((i) => i.color === this.col)).slice(0, 3);
        this.api.sounds.say(`${this.col}! ${this.things.map((i: Item) => `${i.name.toLowerCase()}`).join(', ')}.`);
      }
      const hex = COLOR_HEX[this.col as ColorName];
      bg(c, w, h, '#ffffff');
      const k = pop(t - this.born, 0.6);
      ellipse(c, w / 2, h * 0.4, w * 0.48 * k, h * 0.34 * k, hex + '33');
      const n = this.things.length, s = Math.min(w / (n + 0.6), h * 0.36);
      this.things.forEach((it: Item, i: number) => {
        const kk = pop(t - this.born - 0.4 - i * 0.35, 0.5);
        emoji(c, it.emoji, w / 2 + (i - (n - 1) / 2) * s * 1.05, h * 0.4 + Math.sin(t * 2 + i) * 6, s * 0.8 * kk);
      });
      label(c, this.col, w / 2, h * 0.86, Math.min(w * 0.13, h * 0.12), hex === '#ffbe0b' ? '#c98f00' : hex);
    },
  },
  {
    id: 'count', name: 'Counting', stages: ['play'],
    start(api: SceneApi) { this.api = api; this.n = 0; this.max = 5; this.next = 0; this.thing = pick(COUNTABLE); this.ps = [] as Particle[]; },
    tap(x: number, y: number, t: number) { this.next = t; },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      if (t >= this.next) {
        if (this.n >= this.max) { this.n = 0; this.max = this.max === 5 ? 10 : 5; this.thing = pick(COUNTABLE); }
        this.n++; this.born = t;
        const done = this.n === this.max;
        this.next = t + (done ? 5 : 1.8);
        this.api.sounds.say(done ? `${NUMBER_WORDS[this.n]}! Well done!` : NUMBER_WORDS[this.n]!);
        this.api.sounds.chime(this.n);
        if (done) burst(this.ps, w / 2, h * 0.4, '#ffb703', 50, 320);
      }
      bg(c, w, h, '#eaf7e2');
      const cols = this.max === 10 ? 5 : 5, rows = this.max === 10 ? 2 : 1;
      const s = Math.min(w / (cols + 1), (h * 0.6) / (rows + 0.4));
      for (let i = 0; i < this.n; i++) {
        const r = Math.floor(i / cols), col = i % cols;
        const x = w / 2 + (col - (cols - 1) / 2) * s * 1.05;
        const y = h * 0.38 + (r - (rows - 1) / 2) * s * 1.05;
        const k = i === this.n - 1 ? pop(t - this.born, 0.5) : 1;
        emoji(c, this.thing, x, y, s * 0.82 * k);
      }
      label(c, String(this.n), w / 2, h * 0.84, Math.min(w, h) * 0.18, '#1d3b12');
      stepParticles(c, this.ps, dt);
    },
  },
  {
    id: 'abc', name: 'ABC', stages: ['play'],
    start(api: SceneApi) { this.api = api; this.i = -1; this.next = 0; },
    tap(x: number, y: number, t: number) { if (t - this.born > 1) this.next = t; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) {
        this.i = (this.i + 1) % ABC.length; this.born = t; this.next = t + 7;
        const [l, it] = ABC[this.i]!;
        this.api.sounds.say(`${l}. ${l} is for ${it.name.toLowerCase()}.`);
      }
      const [letter, it] = ABC[this.i]!;
      bg(c, w, h, it.bg);
      const k = pop(t - this.born, 0.6);
      const big = Math.min(w * 0.4, h * 0.55) * k;
      const hues = ['#e63946', '#fb8500', '#2a9d4f', '#3a86ff', '#8338ec'];
      label(c, letter, w * 0.3, h * 0.42, big, hues[this.i % hues.length]);
      label(c, letter.toLowerCase(), w * 0.3 + big * 0.55, h * 0.42 + big * 0.12, big * 0.5, hues[(this.i + 2) % hues.length]);
      emoji(c, it.emoji, w * 0.72, h * 0.42, Math.min(w * 0.32, h * 0.45) * pop(t - this.born - 0.5, 0.6));
      label(c, it.name, w / 2, h * 0.86, Math.min(w * 0.09, h * 0.09), '#1d1b2e');
    },
  },
  {
    id: 'findit', name: 'Find it!', stages: ['play'],
    start(api: SceneApi) { this.api = api; this.round = 0; this.ps = [] as Particle[]; this.newRound(0); },
    newRound(t: number) {
      const pool = pick([ANIMALS, FOOD, VEHICLES, HOME]);
      this.choices = shuffled(pool).slice(0, 3);
      this.answer = pick(this.choices);
      this.born = t; this.won = 0; this.wrong = { i: -1, at: -10 }; this.nextHint = t + 7;
      this.api.sounds.say(`Where is the ${this.answer.name.toLowerCase()}?`);
    },
    tap(x: number, y: number, t: number) {
      if (this.won) return;
      const i = Math.max(0, Math.min(2, Math.floor((x / this.w) * 3)));
      if (this.choices[i] === this.answer) {
        this.won = t; this.api.sounds.say(`Yes! The ${this.answer.name.toLowerCase()}! ${this.answer.says ?? ''}`);
        for (let k = 0; k < 3; k++) burst(this.ps, (i + 0.5) * this.w / 3, this.h * 0.45, ['#ffb703', '#ff66c4', '#3a86ff'][k]!, 30, 320);
        this.api.sounds.chime(4); this.api.sounds.chime(6);
      } else {
        this.wrong = { i, at: t };
        this.api.sounds.say(`That's the ${this.choices[i].name.toLowerCase()}. Where is the ${this.answer.name.toLowerCase()}?`);
      }
    },
    frame(c: C2D, w: number, h: number, t: number, dt: number) {
      this.w = w; this.h = h;
      if (this.won && t - this.won > 3.5) this.newRound(t);
      if (!this.won && t > this.nextHint) { this.nextHint = t + 9; this.api.sounds.say(`Can you find the ${this.answer.name.toLowerCase()}?`); }
      bg(c, w, h, '#f4f1ff');
      const cw = w / 3, s = Math.min(cw * 0.8, h * 0.5);
      this.choices.forEach((it: Item, i: number) => {
        const x = (i + 0.5) * cw, y = h * 0.45;
        const shake = this.wrong.i === i && t - this.wrong.at < 0.5 ? Math.sin((t - this.wrong.at) * 40) * 10 : 0;
        const win = this.won && it === this.answer;
        const scale = win ? 1 + 0.15 * Math.sin((t - this.won) * 6) : this.won ? 0.75 : 1;
        roundRect(c, x - cw * 0.44, y - s * 0.62, cw * 0.88, s * 1.24, 28, win ? '#fff3c4' : '#ffffff');
        emoji(c, it.emoji, x + shake, y, s * 0.82 * scale * pop(t - this.born - i * 0.2, 0.5), this.won && !win ? 0.4 : 1);
      });
      label(c, `Where is the ${this.answer.name.toLowerCase()}?`, w / 2, h * 0.88, Math.min(w * 0.06, h * 0.07), '#2d2250');
      stepParticles(c, this.ps, dt);
    },
  },
  {
    id: 'opposites', name: 'Big and small', stages: ['play'],
    start(api: SceneApi) { this.api = api; this.i = -1; this.next = 0; },
    pairs: [
      ['big', 'small'], ['up', 'down'], ['fast', 'slow'], ['happy', 'sad'], ['in', 'out'], ['day', 'night'],
    ],
    tap(x: number, y: number, t: number) { if (t - this.born > 1) this.next = t; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) {
        this.i = (this.i + 1) % this.pairs.length; this.born = t; this.next = t + 9;
        this.it = pick(ANIMALS.filter((a) => a.name !== 'Snake'));
        const [a, b] = this.pairs[this.i];
        this.api.sounds.say(`${a}, and ${b}.`);
      }
      const [a, b] = this.pairs[this.i] as [string, string];
      const L = w * 0.27, R = w * 0.73, y = h * 0.42, s = Math.min(w * 0.3, h * 0.5);
      const k = t - this.born;
      if (a === 'day') {
        bg(c, w / 2, h, '#9fd8ff'); c.fillStyle = '#1b2150'; c.fillRect(w / 2, 0, w / 2, h);
        emoji(c, '☀️', L, y, s * 0.7); emoji(c, '🌙', R, y, s * 0.6);
        for (let i = 0; i < 12; i++) circle(c, w / 2 + ((i * 97) % 100) / 100 * w / 2, ((i * 61) % 100) / 100 * h * 0.7, 2, '#fff');
      } else {
        bg(c, w, h, '#fffaf0');
        c.fillStyle = '#e9e4f5'; c.fillRect(w / 2 - 2, h * 0.1, 4, h * 0.68);
        if (a === 'big') { emoji(c, this.it.emoji, L, y, s * 0.95); emoji(c, this.it.emoji, R, y + s * 0.25, s * 0.35); }
        if (a === 'up') { emoji(c, this.it.emoji, L, h * 0.2 + Math.sin(k * 2) * 8, s * 0.5); emoji(c, this.it.emoji, R, h * 0.66, s * 0.5); star(c, L, h * 0.08, 14, '#ffb703'); }
        if (a === 'fast') {
          emoji(c, '🐇', ((k * w * 0.35) % (w * 0.46)), y, s * 0.5);
          emoji(c, '🐢', w / 2 + ((k * w * 0.04) % (w * 0.46)), y, s * 0.5);
        }
        if (a === 'happy') {
          for (const [x, happy] of [[L, true], [R, false]] as const) {
            circle(c, x, y, s * 0.38, happy ? '#ffd166' : '#a9c7f0');
            circle(c, x - s * 0.13, y - s * 0.08, s * 0.04, '#222'); circle(c, x + s * 0.13, y - s * 0.08, s * 0.04, '#222');
            c.beginPath();
            if (happy) c.arc(x, y + s * 0.02, s * 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
            else c.arc(x, y + s * 0.28, s * 0.18, 1.15 * Math.PI, 1.85 * Math.PI);
            c.lineWidth = s * 0.04; c.lineCap = 'round'; c.strokeStyle = '#222'; c.stroke();
            if (!happy) ellipse(c, x + s * 0.16, y + s * 0.06 + ((k * 40) % (s * 0.3)), s * 0.03, s * 0.05, '#3a86ff');
          }
        }
        if (a === 'in') {
          for (const [x, inside] of [[L, true], [R, false]] as const) {
            roundRect(c, x - s * 0.35, y - s * 0.05, s * 0.7, s * 0.4, 12, '#c98a4a');
            emoji(c, this.it.emoji, inside ? x : x + s * 0.4, inside ? y - s * 0.05 : y - s * 0.25, s * 0.35);
            if (inside) { c.fillStyle = '#b07636'; c.fillRect(x - s * 0.35, y + s * 0.05, s * 0.7, s * 0.3); }
          }
        }
      }
      const tc = a === 'day' ? '#ffffff' : '#2d2250';
      label(c, a, L, h * 0.86, Math.min(w * 0.08, h * 0.09), a === 'day' ? '#1b2150' : tc);
      label(c, b, R, h * 0.86, Math.min(w * 0.08, h * 0.09), tc);
    },
  },
];
