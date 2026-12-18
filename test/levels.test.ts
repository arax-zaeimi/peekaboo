import { describe, expect, it } from 'vitest';
import { soundPercent } from '../src/client/lib/levels';

describe('soundPercent', () => {
  it('is 0 for silence and 100 for full volume', () => {
    expect(soundPercent(0)).toBe(0);
    expect(soundPercent(1)).toBe(100);
  });

  it('rises with loudness, about 20 points per 10 dB', () => {
    expect(Math.round(soundPercent(0.001))).toBe(0); // −60 dB
    expect(Math.round(soundPercent(0.01))).toBe(40); // −40 dB
    expect(Math.round(soundPercent(0.1))).toBe(80); // −20 dB
    expect(soundPercent(0.1)).toBeGreaterThan(soundPercent(0.01));
  });
});
