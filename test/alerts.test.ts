import { describe, expect, it } from 'vitest';
import type { BabyStatus } from '../src/shared/protocol';
import { AlertWatcher } from '../src/client/lib/alerts';

const status = (o: Partial<BabyStatus> = {}): BabyStatus => ({
  type: 'status', sound: 0, motion: 0, mode: 'play', months: 2, stage: 'newborn', scene: null, auto: true, ambient: [],
  volume: 0.5, left: null, battery: null, camera: true, showingParent: false, ...o,
});
const th = { sound: 60, motion: 25 };

describe('alerts for a watching parent', () => {
  it('alerts for loud sound only after three loud statuses in a row, then stays quiet for a minute', () => {
    const w = new AlertWatcher();
    const loud = status({ sound: 80 });
    expect(w.status(loud, th, 1000)).toEqual([]);
    expect(w.status(loud, th, 2000)).toEqual([]);
    expect(w.status(loud, th, 3000)).toEqual([{ kind: 'loud' }]);
    expect(w.status(loud, th, 4000)).toEqual([]);
    expect(w.status(loud, th, 64_000)).toEqual([{ kind: 'loud' }]);
  });

  it('starts counting again after a quiet status', () => {
    const w = new AlertWatcher();
    w.status(status({ sound: 80 }), th, 1000);
    w.status(status({ sound: 80 }), th, 2000);
    w.status(status({ sound: 10 }), th, 3000);
    expect(w.status(status({ sound: 80 }), th, 4000)).toEqual([]);
  });

  it('alerts for movement only while the baby is asleep', () => {
    const w = new AlertWatcher();
    for (let i = 1; i <= 5; i++) expect(w.status(status({ motion: 90, mode: 'play' }), th, i * 1000)).toEqual([]);
    const sleeping = status({ motion: 90, mode: 'sleep' });
    w.status(sleeping, th, 6000);
    w.status(sleeping, th, 7000);
    expect(w.status(sleeping, th, 8000)).toEqual([{ kind: 'move' }]);
  });

  it('alerts once when the camera is lost, not on every status', () => {
    const w = new AlertWatcher();
    expect(w.status(status(), th, 1000)).toEqual([]);
    expect(w.status(status({ camera: false }), th, 2000)).toEqual([{ kind: 'camera' }]);
    expect(w.status(status({ camera: false }), th, 3000)).toEqual([]);
    w.status(status(), th, 4000);
    expect(w.status(status({ camera: false }), th, 5000)).toEqual([{ kind: 'camera' }]);
  });

  it('logs the end of play time quietly', () => {
    const w = new AlertWatcher();
    w.status(status({ mode: 'play' }), th, 1000);
    expect(w.status(status({ mode: 'rest' }), th, 2000)).toEqual([{ kind: 'time', quiet: true }]);
  });

  it('notices when statuses stop coming, once', () => {
    const w = new AlertWatcher();
    expect(w.silent(1000)).toBe(false); // nothing seen yet
    w.status(status(), th, 1000);
    expect(w.silent(8000)).toBe(false);
    expect(w.silent(9500)).toBe(true);
    expect(w.silent(20_000)).toBe(false);
  });
});
