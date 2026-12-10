// High-contrast scenes for 0–6 months: black, white and a little red, big shapes,
// slow movement. Nothing flashes or moves fast.
import { bg, breathe, circle, ellipse, heart, poly, star, TAU, type C2D, type Scene, type SceneApi } from '../draw.js';
import { CONTRAST_FRIENDS } from '../drawn.js';

const B = '#000', W = '#fff', R = '#e10600';

export const CONTRAST: Scene[] = [
  {
    id: 'spiral', name: 'Spiral', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const arms = 6, max = Math.hypot(w, h) / 2;
      c.save(); c.translate(w / 2, h / 2); c.rotate(t * 0.12);
      c.fillStyle = B;
      for (let a = 0; a < arms; a++) {
        c.beginPath();
        for (let r = 0; r <= max; r += 8) {
          const th = (a / arms) * TAU + r / 90;
          const x = Math.cos(th) * r, y = Math.sin(th) * r;
          if (r === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        for (let r = max; r >= 0; r -= 8) {
          const th = (a / arms) * TAU + r / 90 + TAU / (arms * 2);
          c.lineTo(Math.cos(th) * r, Math.sin(th) * r);
        }
        c.fill();
      }
      c.restore();
    },
  },
  {
    id: 'zigzag', name: 'Zigzag', stages: ['newborn'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const band = Math.max(50, h / 7), tooth = band * 1.4;
      const off = (t * 12) % (tooth * 2);
      c.fillStyle = B;
      for (let y = -band; y < h + band; y += band * 2) {
        c.beginPath();
        c.moveTo(-tooth * 2 + off, y);
        for (let x = -tooth * 2 + off, k = 0; x < w + tooth * 2; x += tooth, k++) c.lineTo(x, y + (k % 2 ? band : 0));
        c.lineTo(w + tooth * 2, y + band * 2); c.lineTo(-tooth * 2, y + band * 2);
        c.closePath(); c.fill();
      }
    },
  },
  {
    id: 'dots', name: 'Polka dots', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const s = Math.min(w, h) / 4;
      for (let y = s / 2, row = 0; y < h + s; y += s, row++) {
        for (let x = (row % 2) * s / 2, col = 0; x < w + s; x += s, col++) {
          const k = breathe(t + (row + col) * 0.6, 6);
          circle(c, x, y, s * (0.22 + 0.1 * k), (row + col) % 7 === 3 ? R : B);
        }
      }
    },
  },
  {
    id: 'squares', name: 'Square tunnel', stages: ['newborn'],
    frame(c: C2D, w: number, h: number, t: number) {
      const max = Math.max(w, h) * 0.75, step = Math.min(w, h) / 12;
      const off = (t * 10) % (step * 2);
      bg(c, w, h, W);
      c.save(); c.translate(w / 2, h / 2); c.rotate(Math.sin(t * TAU / 20) * 0.15);
      for (let r = max + off, i = 0; r > 0; r -= step, i++) {
        c.fillStyle = Math.floor((r - off) / step) % 2 ? B : W;
        c.fillRect(-r, -r, r * 2, r * 2);
      }
      c.restore();
    },
  },
  {
    id: 'waves', name: 'Waves', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const band = Math.max(40, h / 9);
      for (let y = -band, i = 0; y < h + band; y += band * 2, i++) {
        c.beginPath();
        c.moveTo(0, y);
        for (let x = 0; x <= w; x += 10) c.lineTo(x, y + Math.sin(x / (w / 3) * TAU + t * 0.5 + i) * band * 0.45);
        for (let x = w; x >= 0; x -= 10) c.lineTo(x, y + band + Math.sin(x / (w / 3) * TAU + t * 0.5 + i) * band * 0.45);
        c.closePath();
        c.fillStyle = i % 4 === 2 ? R : B;
        c.fill();
      }
    },
  },
  {
    id: 'mobile', name: 'Crib mobile', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const s = Math.min(w, h);
      const top = h * 0.08, bar = w * 0.7;
      c.save(); c.translate(w / 2, top); c.rotate(Math.sin(t * TAU / 14) * 0.06);
      c.fillStyle = B; c.fillRect(-bar / 2, 0, bar, s * 0.015);
      const shapes = 5;
      for (let i = 0; i < shapes; i++) {
        const x = -bar / 2 + (bar / (shapes - 1)) * i;
        const len = s * (0.3 + 0.12 * ((i * 7) % 3));
        const sway = Math.sin(t * TAU / (9 + i) + i) * 0.18;
        c.save(); c.translate(x, 0); c.rotate(sway);
        c.fillStyle = B; c.fillRect(-1.5, 0, 3, len);
        const r = s * 0.075, y = len + r;
        if (i % 3 === 0) circle(c, 0, y, r, i === 3 ? R : B);
        else if (i % 3 === 1) star(c, 0, y, r * 1.2, B);
        else heart(c, 0, y - r * 0.2, r * 0.9, R);
        c.restore();
      }
      c.restore();
    },
  },
  {
    id: 'friends', name: 'Black and white friends', stages: ['newborn', 'contrast'],
    start() { this.i = -1; this.next = 0; },
    frame(c: C2D, w: number, h: number, t: number) {
      if (t >= this.next) { this.i = (this.i + 1) % CONTRAST_FRIENDS.length; this.born = t; this.next = t + 12; }
      bg(c, w, h, W);
      const k = t - this.born;
      const a = Math.min(1, k / 2, (this.next - t) / 2);
      const s = Math.min(w, h) * 0.75 * (0.92 + 0.08 * breathe(t, 8));
      c.globalAlpha = Math.max(0, a);
      CONTRAST_FRIENDS[this.i]!.draw(c, w / 2 + Math.sin(t * TAU / 16) * w * 0.08, h / 2, s);
      c.globalAlpha = 1;
    },
  },
  {
    id: 'diamonds', name: 'Diamonds', stages: ['newborn'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const s = Math.min(w, h) / 5;
      const off = (t * 6) % (s * 2);
      c.fillStyle = B;
      for (let y = -s * 2; y < h + s * 2; y += s) for (let x = -s * 2; x < w + s * 2; x += s * 2) {
        const xx = x + ((Math.round(y / s) % 2) ? s : 0) + off;
        poly(c, [[xx, y - s / 2], [xx + s / 2, y], [xx, y + s / 2], [xx - s / 2, y]], B);
      }
    },
  },
  {
    id: 'starburst', name: 'Sunburst', stages: ['newborn', 'contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const rays = 16, r = Math.hypot(w, h);
      c.save(); c.translate(w / 2, h / 2); c.rotate(t * 0.08);
      c.fillStyle = B;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * TAU;
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, a, a + TAU / rays / 2); c.closePath(); c.fill();
      }
      c.restore();
      circle(c, w / 2, h / 2, Math.min(w, h) * (0.12 + 0.02 * breathe(t, 6)), R, W, 8);
    },
  },
  {
    id: 'caterpillar', name: 'Caterpillar', stages: ['contrast', 'peekaboo'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      c.fillStyle = B; c.fillRect(0, h * 0.78, w, h * 0.22);
      const r = Math.min(w, h) * 0.07, n = 7, span = w + n * r * 2.4;
      const head = ((t * 40) % span) - n * r * 1.6;
      for (let i = n - 1; i >= 0; i--) {
        const x = head - i * r * 1.6;
        const y = h * 0.78 - r - Math.abs(Math.sin(t * 2 - i * 0.6)) * r * 0.6;
        circle(c, x, y, r, i === 0 ? R : i % 2 ? B : W, B, r * 0.15);
        if (i === 0) {
          circle(c, x + r * 0.35, y - r * 0.25, r * 0.22, W); circle(c, x + r * 0.4, y - r * 0.25, r * 0.1, B);
          c.strokeStyle = B; c.lineWidth = r * 0.12;
          c.beginPath(); c.moveTo(x, y - r); c.lineTo(x - r * 0.2, y - r * 1.7); c.stroke();
          c.beginPath(); c.moveTo(x + r * 0.3, y - r * 0.9); c.lineTo(x + r * 0.5, y - r * 1.6); c.stroke();
        }
      }
    },
  },
  {
    id: 'heart', name: 'Beating heart', stages: ['contrast'],
    start(api: SceneApi) { this.api = api; this.beat = -1; },
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, B);
      const k = breathe(t, 2.4);
      const n = Math.floor(t / 2.4);
      if (n !== this.beat) { this.beat = n; this.api.sounds.tone(70, { dur: 0.25, gain: 0.25 }); }
      heart(c, w / 2, h / 2, Math.min(w, h) * (0.22 + 0.03 * k), R);
      heart(c, w / 2 - Math.min(w, h) * 0.07, h / 2 - Math.min(w, h) * 0.08, Math.min(w, h) * 0.04, W);
    },
  },
  {
    id: 'pendulum', name: 'Swinging ball', stages: ['contrast'],
    frame(c: C2D, w: number, h: number, t: number) {
      bg(c, w, h, W);
      const len = h * 0.62, a = Math.sin(t * TAU / 6) * 0.7;
      const x = w / 2 + Math.sin(a) * len, y = h * 0.08 + Math.cos(a) * len;
      c.strokeStyle = B; c.lineWidth = 6;
      c.beginPath(); c.moveTo(w / 2, h * 0.08); c.lineTo(x, y); c.stroke();
      const r = Math.min(w, h) * 0.13;
      circle(c, x, y, r, R, B, r * 0.1);
      c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip();
      c.fillStyle = W; c.fillRect(x - r, y - r * 0.12, r * 2, r * 0.24);
      c.restore();
      ellipse(c, w / 2, h * 0.08, 14, 14, B);
    },
  },
];
