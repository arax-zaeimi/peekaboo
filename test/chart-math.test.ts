import { describe, expect, it } from 'vitest';
import { bandPath, columnLayout, columnPath, growthScale, linePath, niceTicks, type Curve } from '../src/client/lib/chart-math';

describe('niceTicks', () => {
  it('starts at 0 and steps by round numbers to the top', () => {
    expect(niceTicks(9)).toEqual([0, 5, 10]);
    expect(niceTicks(100)).toEqual([0, 50, 100]);
    expect(niceTicks(7, 3)).toEqual([0, 2.5, 5, 7.5]);
  });
  it('has something to draw with no data', () => {
    expect(niceTicks(0)).toEqual([0, 1]);
  });
});

describe('columnLayout', () => {
  const data = [3, 6, 9].map((value, i) => ({ key: String(i), label: String(i), value, tip: '' }));
  it('puts the tallest column at the top of the plot and zero at the foot', () => {
    const l = columnLayout(data, 330, 160);
    const yMax = l.ticks[l.ticks.length - 1]!;
    expect(l.y(0)).toBeCloseTo(l.top + l.plotH);
    expect(l.y(yMax)).toBeCloseTo(l.top);
    expect(l.slot).toBe((330 - l.axisW) / 3);
  });
  it('keeps a typical-range band in view even when the data is smaller', () => {
    const l = columnLayout(data, 330, 160, { min: 10, max: 20 });
    expect(l.ticks[l.ticks.length - 1]!).toBeGreaterThanOrEqual(20);
  });
  it('names every column for a week and fewer for a month', () => {
    expect(columnLayout(data, 330, 160).every).toBe(1);
    const month = Array.from({ length: 30 }, (_, i) => ({ key: String(i), label: '', value: 1, tip: '' }));
    expect(columnLayout(month, 330, 160).every).toBeGreaterThan(1);
  });
  it('draws nothing before the width is known', () => {
    expect(columnLayout(data, 0, 160).slot).toBe(0);
  });
});

describe('columnPath', () => {
  it('is empty for no height and a closed shape otherwise', () => {
    expect(columnPath(10, 20, 100, 100)).toBe('');
    expect(columnPath(10, 20, 100, 60)).toMatch(/^M10,100 .* Z$/);
  });
});

describe('growth chart', () => {
  const curves: Curve[] = [
    { p: 3, points: [{ months: 0, value: 2.5 }, { months: 6, value: 6 }] },
    { p: 97, points: [{ months: 0, value: 4.3 }, { months: 6, value: 9.5 }] },
  ];
  const points = [{ months: 3, value: 6, tip: '' }];
  const sc = growthScale(curves, points, 6, 330, 280);
  it('maps months across the plot and values up it', () => {
    expect(sc.x(0)).toBe(sc.left);
    expect(sc.x(6)).toBeCloseTo(sc.left + sc.plotW);
    expect(sc.y(9.5)).toBeLessThan(sc.y(2.5));
    expect(sc.xTicks[0]).toBe(0);
    expect(sc.yTicks.length).toBeGreaterThan(1);
  });
  it('draws a line and a closed band', () => {
    expect(linePath(curves[0]!.points, sc)).toMatch(/^M[\d.]+,[\d.]+ L/);
    expect(bandPath(curves[0]!, curves[1]!, sc)).toMatch(/ Z$/);
  });
});
