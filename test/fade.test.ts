import { afterEach, describe, expect, it, vi } from 'vitest';
import { FADE_MS, FADE_START, fadeIn } from '../src/client/baby/fade';

describe('a song starts quietly', () => {
  afterEach(() => vi.useRealTimers());

  it('begins very low, rises slowly and ends at the chosen volume', () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    fadeIn((f) => seen.push(f));
    expect(seen[0]).toBe(FADE_START);
    expect(FADE_START).toBeLessThan(0.1);
    vi.advanceTimersByTime(FADE_MS / 2);
    expect(seen.at(-1)!).toBeLessThan(0.5); // still quiet halfway
    vi.advanceTimersByTime(FADE_MS);
    expect(seen.at(-1)).toBe(1);
    expect(seen.every((v, i) => i === 0 || v >= seen[i - 1]!)).toBe(true);
  });

  it('stops rising when cancelled', () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const stop = fadeIn((f) => seen.push(f));
    vi.advanceTimersByTime(1000);
    stop();
    const n = seen.length;
    vi.advanceTimersByTime(FADE_MS);
    expect(seen.length).toBe(n);
  });
});
