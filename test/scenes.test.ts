import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/shared/protocol.js';
import { ALL_SCENES, sceneById, scenesFor } from '../src/client/baby/scenes.js';
import { ABC, ANIMALS, FOOD, HOME, SKY, VEHICLES } from '../src/client/baby/items.js';

/** A canvas context that accepts every call, and fails on drawing with a non-finite number. */
function stubContext() {
  const calls: string[] = [];
  const gradient = { addColorStop() {} };
  const target: Record<string, unknown> = {};
  return {
    calls,
    ctx: new Proxy(target, {
      get(_t, prop: string) {
        if (prop in target) return target[prop];
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
        if (prop === 'measureText') return (s: string) => ({ width: s.length * 10 });
        return (...args: unknown[]) => {
          for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${prop} called with ${a}`);
          calls.push(prop);
        };
      },
      set(_t, prop: string, v) { target[prop] = v; return true; },
    }) as unknown as CanvasRenderingContext2D,
  };
}

const said: string[] = [];
const sounds = {
  chime() {}, pop() {}, tone() {}, start() {}, stop() {}, stopAll() {}, playing: () => [],
  say(text: string) { said.push(text); },
} as never;

describe('baby screen scenes', () => {
  it('offers plenty of scenes for every age', () => {
    for (const stage of STAGES) expect(scenesFor(stage.id).length, stage.label).toBeGreaterThanOrEqual(12);
  });

  it('has unique scene ids', () => {
    const ids = ALL_SCENES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has large picture collections', () => {
    expect(ANIMALS.length + VEHICLES.length + FOOD.length + HOME.length + SKY.length).toBeGreaterThan(130);
    expect(ABC).toHaveLength(26);
  });

  for (const meta of ALL_SCENES) {
    it(`runs "${meta.name}" for 40 seconds with taps, at phone and tablet sizes`, () => {
      for (const [w, h] of [[1024, 768], [390, 844]] as const) {
        const scene = sceneById(meta.id)!;
        const { ctx, calls } = stubContext();
        scene.start?.({ sounds });
        for (let i = 0, t = 0; i < 800; i++, t += 0.05) {
          scene.frame(ctx, w, h, t, 0.05);
          if (i % 37 === 5) scene.tap?.((i * 53) % w, (i * 31) % h, t);
          if (i % 11 === 3) scene.move?.((i * 17) % w, (i * 7) % h, t);
        }
        expect(calls.length).toBeGreaterThan(100);
      }
    });
  }
});
