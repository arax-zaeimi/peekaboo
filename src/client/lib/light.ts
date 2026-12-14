// The night light: the baby's phone lights its own screen a soft, dim warm white, at a level a
// parent sets from the watching phone. It works with the front camera, which faces the same way
// as the screen. There is deliberately no flashlight: a bright white light could switch on in a
// baby's eyes, and browsers can't dim it.

/** The level the light always turns on at: very dim. A parent brightens it from there. */
export const START_LIGHT = 5;

/** 0 (off) to 100, in whole steps; anything odd from the other phone becomes off. */
export function clampLight(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
}

/**
 * The level the baby's phone takes from a command, given the level it has now. Turning on from
 * off never goes above START_LIGHT, whatever the other phone asked for, so the light can't
 * come on bright by accident; once on, the slider sets any level.
 */
export function nextLight(was: number, level: unknown): number {
  const l = clampLight(level);
  return was > 0 ? l : Math.min(l, START_LIGHT);
}

/** Full brightness: a warm white (about 3500 K), light enough to see the room by, low in blue. */
const WARM_WHITE = [255, 200, 140] as const;

/**
 * The screen colour for a level: warm white, never cold white or blue (gentlest on a baby's
 * eyes). The curve is steep at the bottom, so the low end of the slider is really dim.
 */
export function lightColor(level: number): string {
  const l = clampLight(level);
  if (!l) return 'rgb(0, 0, 0)';
  const b = 0.04 + 0.96 * (l / 100) ** 1.6;
  const [r, g, bl] = WARM_WHITE.map((c) => Math.round(c * b));
  return `rgb(${r}, ${g}, ${bl})`;
}
