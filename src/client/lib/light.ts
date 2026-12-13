// The night light: the baby's phone lights its own screen a warm, dim amber, at a level a parent
// sets from the watching phone. It works with the front camera, which faces the same way as the
// screen. There is deliberately no flashlight: a bright white light could switch on in a baby's
// eyes, and browsers can't dim it.

/** The parent's last chosen level, used when the light is turned on again. */
export const DEFAULT_LIGHT = 20;

/** 0 (off) to 100, in whole steps; anything odd from the other phone becomes off. */
export function clampLight(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
}

/**
 * The screen colour for a level: warm amber, never white or blue (gentlest on a baby's eyes).
 * The curve is steep at the bottom, so the low end of the slider is really dim.
 */
export function lightColor(level: number): string {
  const l = clampLight(level);
  if (!l) return 'rgb(0, 0, 0)';
  const b = 0.04 + 0.96 * (l / 100) ** 1.6;
  return `rgb(${Math.round(255 * b)}, ${Math.round(150 * b)}, ${Math.round(50 * b)})`;
}
