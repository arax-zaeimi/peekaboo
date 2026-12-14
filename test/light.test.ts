import { describe, expect, it } from 'vitest';
import { lowLightConstraints } from '../src/client/lib/camera.js';
import { clampLight, lightColor, nextLight, START_LIGHT } from '../src/client/lib/light.js';
import { guestMaySend } from '../src/shared/protocol.js';

const rgb = (c: string) => c.match(/\d+/g)!.map(Number) as [number, number, number];

describe('night light', () => {
  it('keeps levels whole and between 0 and 100, and turns anything odd off', () => {
    expect(clampLight(42.4)).toBe(42);
    expect(clampLight(-5)).toBe(0);
    expect(clampLight(500)).toBe(100);
    expect(clampLight('x')).toBe(0);
    expect(clampLight(undefined)).toBe(0);
    expect(clampLight(Infinity)).toBe(0);
  });

  it('is black when off, warm white at every level, and brighter as the level goes up', () => {
    expect(lightColor(0)).toBe('rgb(0, 0, 0)');
    let last = -1;
    for (const level of [1, 5, 20, 50, 100]) {
      const [r, g, b] = rgb(lightColor(level));
      expect(r).toBeGreaterThan(g); // never cold white or blue: red over green over blue
      expect(g).toBeGreaterThan(b);
      expect(r).toBeGreaterThan(last);
      last = r;
    }
    const [r, g, b] = rgb(lightColor(100));
    expect(r).toBe(255);
    expect(g / r).toBeGreaterThan(0.75); // whitish enough to light a room, not orange
    expect(b / r).toBeLessThan(0.6); // still low in blue
    expect(rgb(lightColor(1))[0]).toBeLessThan(15); // the bottom of the slider is really dim
  });

  it('always turns on very dim, whatever level is asked for', () => {
    expect(START_LIGHT).toBeLessThanOrEqual(5);
    expect(nextLight(0, 100)).toBe(START_LIGHT);
    expect(nextLight(0, 2)).toBe(2);
    expect(nextLight(0, 0)).toBe(0);
    expect(nextLight(START_LIGHT, 80)).toBe(80); // once on, the slider sets any level
    expect(nextLight(40, 0)).toBe(0);
    expect(nextLight(40, 'x')).toBe(0);
  });

  it('may be set by a guest only with the screen permission', () => {
    expect(guestMaySend(['screen'], { type: 'light' })).toBe(true);
    expect(guestMaySend(['talk', 'photo', 'show'], { type: 'light' })).toBe(false);
  });
});

describe('night view on the camera', () => {
  const android = {
    exposureMode: ['manual', 'continuous'],
    exposureCompensation: { min: -2, max: 2 },
    brightness: { min: 0, max: 100 },
    focusMode: ['continuous', 'manual'],
  };

  it('asks for the brightest picture the camera allows, at fewer frames a second', () => {
    const c = lowLightConstraints(android, true);
    expect(c.frameRate).toEqual({ ideal: 10, max: 15 });
    expect(c.advanced?.[0]).toEqual({ exposureMode: 'continuous', exposureCompensation: 2, brightness: 100, focusMode: 'continuous' });
  });

  it('puts brightness back to what it was before', () => {
    const c = lowLightConstraints(android, false, 37);
    expect(c.frameRate).toEqual({ ideal: 30 });
    expect(c.advanced?.[0]).toEqual({ exposureMode: 'continuous', exposureCompensation: 0, brightness: 37 });
  });

  it('only changes the frame rate on a camera that lists nothing (iPhone)', () => {
    expect(lowLightConstraints({}, true)).toEqual({ frameRate: { ideal: 10, max: 15 } });
  });
});
