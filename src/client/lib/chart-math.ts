// The numbers behind the two charts (a column chart and the WHO growth chart): ticks, scales and
// SVG paths. The web app and the phone app draw them with their own components from the same maths.

/** Clean axis ticks: 0 and a few round steps up to the top. */
export function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
  if (out[out.length - 1]! < max) out.push(Math.round((out[out.length - 1]! + step) * 1000) / 1000);
  return out;
}

export interface Column { key: string; label: string; value: number; tip: string }

export interface ColumnLayout {
  ticks: number[];
  /** Pixel position of a value. */
  y: (v: number) => number;
  /** Pixel centre of column i. */
  cx: (i: number) => number;
  axisW: number;
  top: number;
  plotH: number;
  slot: number;
  barW: number;
  /** A month has too many columns to name them all: name every nth, ending with the last. */
  every: number;
}

/** Where the columns, the axis and the labels go in a box of this size. `band` is a typical range kept in view. */
export function columnLayout(data: Column[], width: number, height: number, band?: { min: number; max: number }): ColumnLayout {
  const axisW = 30, bottom = 22, top = 18;
  const plotH = height - bottom - top;
  const max = Math.max(...data.map((d) => d.value), band?.max ?? 0, 1);
  const ticks = niceTicks(max);
  const yMax = ticks[ticks.length - 1]!;
  const slot = width > axisW ? (width - axisW) / data.length : 0;
  return {
    ticks, axisW, top, plotH, slot,
    y: (v) => top + plotH - (v / yMax) * plotH,
    barW: Math.min(24, slot * 0.55),
    cx: (i) => axisW + slot * i + slot / 2,
    every: slot ? Math.max(1, Math.ceil(18 / slot)) : 1,
  };
}

/** A column with a 4px rounded top and a square foot. `base` and `top` are pixel heights. */
export function columnPath(x0: number, barW: number, base: number, top: number): string {
  const h = base - top;
  if (h <= 0) return '';
  const r = Math.min(4, h / 2, barW / 2);
  return `M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${base} Z`;
}

export interface Curve { p: number; points: { months: number; value: number }[] }
export interface GrowthPoint { months: number; value: number; tip: string }

export interface GrowthScale {
  left: number;
  top: number;
  plotW: number;
  plotH: number;
  x: (months: number) => number;
  y: (value: number) => number;
  yTicks: number[];
  xTicks: number[];
}

/** Scales that fit the WHO curves and the baby's own points into a box of this size. */
export function growthScale(curves: Curve[], points: GrowthPoint[], maxMonths: number, width: number, height: number): GrowthScale {
  const left = 36, right = 34, top = 12, bottom = 26;
  const all = [...curves.flatMap((c) => c.points.map((p) => p.value)), ...points.map((p) => p.value)];
  const lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.06;
  const yMin = Math.max(0, Math.floor(lo - pad)), yMax = Math.ceil(hi + pad);
  const plotW = Math.max(0, width - left - right), plotH = height - top - bottom;
  const step = (yMax - yMin) > 40 ? 10 : (yMax - yMin) > 16 ? 5 : (yMax - yMin) > 8 ? 2 : 1;
  const yTicks: number[] = [];
  for (let v = Math.ceil(yMin / step) * step; v <= yMax; v += step) yTicks.push(v);
  const xStep = maxMonths > 12 ? 3 : maxMonths > 6 ? 2 : 1;
  const xTicks: number[] = [];
  for (let m = 0; m <= maxMonths; m += xStep) xTicks.push(m);
  return {
    left, top, plotW, plotH, yTicks, xTicks,
    x: (m) => left + (m / maxMonths) * plotW,
    y: (v) => top + plotH - ((v - yMin) / (yMax - yMin)) * plotH,
  };
}

type Pt = { months: number; value: number };

export function linePath(pts: Pt[], s: Pick<GrowthScale, 'x' | 'y'>): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${s.x(p.months).toFixed(1)},${s.y(p.value).toFixed(1)}`).join(' ');
}

/** The area between two curves. */
export function bandPath(a: Curve, b: Curve, s: Pick<GrowthScale, 'x' | 'y'>): string {
  return `${linePath(a.points, s)} ${b.points.slice().reverse().map((p) => `L${s.x(p.months).toFixed(1)},${s.y(p.value).toFixed(1)}`).join(' ')} Z`;
}

// ---------- a measurement over time (a pet's weight) ----------
export interface TimePoint { at: number; value: number; tip: string }

export interface TimeScale {
  left: number;
  top: number;
  plotW: number;
  plotH: number;
  x: (at: number) => number;
  y: (value: number) => number;
  yTicks: number[];
  /** A few evenly spaced moments for the axis, from the first weigh-in to now. */
  xTicks: number[];
}

/** Scales that fit weigh-ins into a box of this size. The time axis covers at least 60 days and ends today. */
export function timeScale(points: { at: number; value: number }[], now: number, width: number, height: number): TimeScale {
  const left = 38, right = 14, top = 12, bottom = 26;
  const DAY = 86_400_000;
  const end = Math.max(now, ...points.map((p) => p.at));
  const start = Math.min(end - 60 * DAY, ...points.map((p) => p.at));
  const lo = Math.min(...points.map((p) => p.value)), hi = Math.max(...points.map((p) => p.value));
  const pad = Math.max((hi - lo) * 0.15, hi * 0.03);
  const yMin = Math.max(0, Math.floor((lo - pad) * 10) / 10), yMax = Math.ceil((hi + pad) * 10) / 10;
  const plotW = Math.max(0, width - left - right), plotH = height - top - bottom;
  const span = yMax - yMin;
  const step = span > 40 ? 10 : span > 16 ? 5 : span > 8 ? 2 : span > 4 ? 1 : span > 2 ? 0.5 : span > 1 ? 0.2 : 0.1;
  const yTicks: number[] = [];
  for (let v = Math.ceil(yMin / step) * step; v <= yMax + 1e-9; v += step) yTicks.push(Math.round(v * 100) / 100);
  const xTicks = [0, 1, 2, 3].map((i) => start + ((end - start) * i) / 3);
  return {
    left, top, plotW, plotH, yTicks, xTicks,
    x: (at) => left + ((at - start) / (end - start)) * plotW,
    y: (v) => top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH,
  };
}

export function timePath(points: { at: number; value: number }[], s: Pick<TimeScale, 'x' | 'y'>): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${s.x(p.at).toFixed(1)},${s.y(p.value).toFixed(1)}`).join(' ');
}
