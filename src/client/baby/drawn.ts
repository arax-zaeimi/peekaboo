// Animals drawn in code with simple shapes, centred on x,y and roughly s wide.
import { circle, ellipse, eye, poly, smile, TAU, type C2D } from './draw.js';

export interface Drawn { name: string; says: string; bg: string; draw(c: C2D, x: number, y: number, s: number): void }

export const DRAWN: Drawn[] = [
  {
    name: 'Duck', says: 'Quack quack!', bg: '#7fd3f7',
    draw(c: C2D, x: number, y: number, s: number) {
      circle(c, x, y + s * 0.15, s * 0.38, '#ffd21f');
      circle(c, x + s * 0.22, y - s * 0.22, s * 0.22, '#ffd21f');
      poly(c, [[x + s * 0.4, y - s * 0.24], [x + s * 0.6, y - s * 0.17], [x + s * 0.4, y - s * 0.1]], '#ff8a00');
      eye(c, x + s * 0.27, y - s * 0.28, s * 0.045);
      poly(c, [[x - s * 0.2, y + s * 0.05], [x + s * 0.12, y + s * 0.1], [x - s * 0.1, y + s * 0.3]], '#f5b800');
    },
  },
  {
    name: 'Cat', says: 'Meow!', bg: '#ffd6e0',
    draw(c: C2D, x: number, y: number, s: number) {
      poly(c, [[x - s * 0.38, y - s * 0.12], [x - s * 0.3, y - s * 0.52], [x - s * 0.08, y - s * 0.3]], '#ff9d3c');
      poly(c, [[x + s * 0.38, y - s * 0.12], [x + s * 0.3, y - s * 0.52], [x + s * 0.08, y - s * 0.3]], '#ff9d3c');
      circle(c, x, y, s * 0.4, '#ff9d3c');
      eye(c, x - s * 0.15, y - s * 0.05, s * 0.06);
      eye(c, x + s * 0.15, y - s * 0.05, s * 0.06);
      poly(c, [[x - s * 0.05, y + s * 0.08], [x + s * 0.05, y + s * 0.08], [x, y + s * 0.14]], '#e0436b');
      c.strokeStyle = '#5a3210'; c.lineWidth = Math.max(2, s * 0.012);
      for (const d of [-1, 1]) for (const k of [-0.04, 0.04]) {
        c.beginPath(); c.moveTo(x + d * s * 0.12, y + s * 0.13); c.lineTo(x + d * s * 0.42, y + s * (0.1 + k * 2)); c.stroke();
      }
    },
  },
  {
    name: 'Frog', says: 'Ribbit!', bg: '#c6f0b0',
    draw(c: C2D, x: number, y: number, s: number) {
      circle(c, x - s * 0.2, y - s * 0.28, s * 0.14, '#2fa84f');
      circle(c, x + s * 0.2, y - s * 0.28, s * 0.14, '#2fa84f');
      c.beginPath(); c.ellipse(x, y + s * 0.05, s * 0.45, s * 0.32, 0, 0, TAU); c.fillStyle = '#2fa84f'; c.fill();
      circle(c, x - s * 0.2, y - s * 0.28, s * 0.09, '#fff'); eye(c, x - s * 0.2, y - s * 0.28, s * 0.05);
      circle(c, x + s * 0.2, y - s * 0.28, s * 0.09, '#fff'); eye(c, x + s * 0.2, y - s * 0.28, s * 0.05);
      c.beginPath(); c.arc(x, y + s * 0.02, s * 0.25, 0.15 * Math.PI, 0.85 * Math.PI);
      c.strokeStyle = '#0f5c25'; c.lineWidth = s * 0.03; c.stroke();
    },
  },
  {
    name: 'Fish', says: 'Blub blub!', bg: '#9fdcff',
    draw(c: C2D, x: number, y: number, s: number) {
      poly(c, [[x - s * 0.3, y], [x - s * 0.55, y - s * 0.22], [x - s * 0.55, y + s * 0.22]], '#ff6b3d');
      c.beginPath(); c.ellipse(x, y, s * 0.38, s * 0.26, 0, 0, TAU); c.fillStyle = '#ff8c42'; c.fill();
      c.beginPath(); c.ellipse(x - s * 0.02, y, s * 0.07, s * 0.24, 0, 0, TAU); c.fillStyle = '#fff'; c.fill();
      eye(c, x + s * 0.2, y - s * 0.06, s * 0.055);
    },
  },
  {
    name: 'Bear', says: 'Grrr!', bg: '#ffe7a8',
    draw(c: C2D, x: number, y: number, s: number) {
      circle(c, x - s * 0.3, y - s * 0.3, s * 0.14, '#8a5a2b'); circle(c, x - s * 0.3, y - s * 0.3, s * 0.07, '#d9a066');
      circle(c, x + s * 0.3, y - s * 0.3, s * 0.14, '#8a5a2b'); circle(c, x + s * 0.3, y - s * 0.3, s * 0.07, '#d9a066');
      circle(c, x, y, s * 0.42, '#8a5a2b');
      c.beginPath(); c.ellipse(x, y + s * 0.13, s * 0.17, s * 0.13, 0, 0, TAU); c.fillStyle = '#d9a066'; c.fill();
      circle(c, x, y + s * 0.07, s * 0.06, '#2b1a0c');
      eye(c, x - s * 0.15, y - s * 0.08, s * 0.05); eye(c, x + s * 0.15, y - s * 0.08, s * 0.05);
    },
  },
  {
    name: 'Pig', says: 'Oink oink!', bg: '#d7f3ff',
    draw(c: C2D, x: number, y: number, s: number) {
      poly(c, [[x - s * 0.35, y - s * 0.15], [x - s * 0.3, y - s * 0.45], [x - s * 0.1, y - s * 0.32]], '#f48fb1');
      poly(c, [[x + s * 0.35, y - s * 0.15], [x + s * 0.3, y - s * 0.45], [x + s * 0.1, y - s * 0.32]], '#f48fb1');
      circle(c, x, y, s * 0.4, '#f8a5c2');
      c.beginPath(); c.ellipse(x, y + s * 0.1, s * 0.16, s * 0.11, 0, 0, TAU); c.fillStyle = '#f06292'; c.fill();
      circle(c, x - s * 0.06, y + s * 0.1, s * 0.03, '#8e1f4b'); circle(c, x + s * 0.06, y + s * 0.1, s * 0.03, '#8e1f4b');
      eye(c, x - s * 0.15, y - s * 0.1, s * 0.05); eye(c, x + s * 0.15, y - s * 0.1, s * 0.05);
    },
  },
];


/** Black-and-white (and a little red) friends for the youngest babies. */
export const CONTRAST_FRIENDS: Drawn[] = [
  {
    name: 'Panda', says: '', bg: '#fff',
    draw(c, x, y, s) {
      circle(c, x - s * 0.3, y - s * 0.32, s * 0.14, '#000');
      circle(c, x + s * 0.3, y - s * 0.32, s * 0.14, '#000');
      circle(c, x, y, s * 0.42, '#fff', '#000', s * 0.03);
      ellipse(c, x - s * 0.15, y - s * 0.04, s * 0.1, s * 0.13, '#000', 0.4);
      ellipse(c, x + s * 0.15, y - s * 0.04, s * 0.1, s * 0.13, '#000', -0.4);
      circle(c, x - s * 0.14, y - s * 0.06, s * 0.035, '#fff');
      circle(c, x + s * 0.14, y - s * 0.06, s * 0.035, '#fff');
      ellipse(c, x, y + s * 0.12, s * 0.07, s * 0.05, '#000');
      smile(c, x, y + s * 0.13, s * 0.09, '#000', s * 0.025);
    },
  },
  {
    name: 'Penguin', says: '', bg: '#fff',
    draw(c, x, y, s) {
      ellipse(c, x, y, s * 0.32, s * 0.46, '#000');
      ellipse(c, x, y + s * 0.08, s * 0.22, s * 0.34, '#fff');
      circle(c, x - s * 0.09, y - s * 0.22, s * 0.05, '#fff'); circle(c, x - s * 0.09, y - s * 0.22, s * 0.025, '#000');
      circle(c, x + s * 0.09, y - s * 0.22, s * 0.05, '#fff'); circle(c, x + s * 0.09, y - s * 0.22, s * 0.025, '#000');
      poly(c, [[x - s * 0.06, y - s * 0.14], [x + s * 0.06, y - s * 0.14], [x, y - s * 0.06]], '#e10600');
      ellipse(c, x - s * 0.12, y + s * 0.46, s * 0.1, s * 0.04, '#e10600');
      ellipse(c, x + s * 0.12, y + s * 0.46, s * 0.1, s * 0.04, '#e10600');
    },
  },
  {
    name: 'Ladybird', says: '', bg: '#fff',
    draw(c, x, y, s) {
      circle(c, x, y - s * 0.32, s * 0.16, '#000');
      circle(c, x, y + s * 0.05, s * 0.36, '#e10600', '#000', s * 0.03);
      c.fillStyle = '#000'; c.fillRect(x - s * 0.015, y - s * 0.3, s * 0.03, s * 0.7);
      for (const [dx, dy] of [[-0.18, -0.08], [0.18, -0.08], [-0.2, 0.15], [0.2, 0.15], [-0.08, 0.28], [0.08, 0.28]] as const) {
        circle(c, x + dx * s, y + dy * s, s * 0.06, '#000');
      }
      circle(c, x - s * 0.06, y - s * 0.36, s * 0.035, '#fff');
      circle(c, x + s * 0.06, y - s * 0.36, s * 0.035, '#fff');
    },
  },
  {
    name: 'Owl', says: '', bg: '#fff',
    draw(c, x, y, s) {
      poly(c, [[x - s * 0.32, y - s * 0.3], [x - s * 0.2, y - s * 0.5], [x - s * 0.08, y - s * 0.32]], '#000');
      poly(c, [[x + s * 0.32, y - s * 0.3], [x + s * 0.2, y - s * 0.5], [x + s * 0.08, y - s * 0.32]], '#000');
      ellipse(c, x, y, s * 0.36, s * 0.44, '#000');
      for (const d of [-1, 1]) {
        circle(c, x + d * s * 0.15, y - s * 0.15, s * 0.14, '#fff');
        circle(c, x + d * s * 0.15, y - s * 0.15, s * 0.07, '#000');
        circle(c, x + d * s * 0.13, y - s * 0.17, s * 0.025, '#fff');
      }
      poly(c, [[x - s * 0.05, y - s * 0.02], [x + s * 0.05, y - s * 0.02], [x, y + s * 0.08]], '#e10600');
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - (i % 2); j++) {
        smile(c, x + (j - 1 + (i % 2) * 0.5) * s * 0.12, y + s * (0.12 + i * 0.09), s * 0.04, '#fff', s * 0.018);
      }
    },
  },
  {
    name: 'Zebra', says: '', bg: '#fff',
    draw(c, x, y, s) {
      c.save();
      c.beginPath(); c.ellipse(x, y, s * 0.3, s * 0.44, 0, 0, TAU); c.fillStyle = '#fff'; c.fill();
      c.lineWidth = s * 0.03; c.strokeStyle = '#000'; c.stroke();
      c.clip();
      c.fillStyle = '#000';
      for (let i = -4; i <= 4; i++) c.fillRect(x - s * 0.4, y + i * s * 0.1, s * 0.8, s * 0.045);
      c.restore();
      ellipse(c, x, y + s * 0.3, s * 0.2, s * 0.13, '#000');
      circle(c, x - s * 0.13, y - s * 0.1, s * 0.07, '#fff', '#000', s * 0.02); circle(c, x - s * 0.13, y - s * 0.1, s * 0.035, '#000');
      circle(c, x + s * 0.13, y - s * 0.1, s * 0.07, '#fff', '#000', s * 0.02); circle(c, x + s * 0.13, y - s * 0.1, s * 0.035, '#000');
    },
  },
];

/** A rubber duck, drawn so it can bob and turn in the bath scene. */
export function rubberDuck(c: C2D, x: number, y: number, s: number, color = '#ffd21f'): void {
  ellipse(c, x, y + s * 0.15, s * 0.42, s * 0.28, color);
  circle(c, x + s * 0.2, y - s * 0.15, s * 0.22, color);
  poly(c, [[x + s * 0.38, y - s * 0.17], [x + s * 0.6, y - s * 0.1], [x + s * 0.38, y - s * 0.03]], '#ff8a00');
  eye(c, x + s * 0.26, y - s * 0.22, s * 0.045);
  ellipse(c, x - s * 0.08, y + s * 0.12, s * 0.2, s * 0.1, 'rgba(0,0,0,0.08)', -0.3);
}
