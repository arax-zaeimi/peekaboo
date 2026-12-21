// The dark screens: black for Sleep, and for Rest a few faint stars and a dim crescent moon.
type Star = readonly [number, number, number];

export const makeStars = (): Star[] => Array.from({ length: 40 }, () => [Math.random(), Math.random(), Math.random()] as const);

export function drawNight(ctx: CanvasRenderingContext2D, stars: readonly Star[], w: number, h: number, t: number, moon: boolean): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  if (!moon) return;
  for (const [x, y, p] of stars) {
    ctx.globalAlpha = 0.15 + 0.15 * Math.sin(t * 0.5 + p * 6);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x * w, y * h, 2, 2);
  }
  ctx.globalAlpha = 0.35;
  const r = Math.min(w, h) * 0.12;
  ctx.beginPath(); ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2); ctx.fillStyle = '#f6e7b0'; ctx.fill();
  ctx.beginPath(); ctx.arc(w / 2 + r * 0.45, h / 2 - r * 0.3, r * 0.9, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
  ctx.globalAlpha = 1;
}
