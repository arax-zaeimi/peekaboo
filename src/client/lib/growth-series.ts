// What the growth chart shows for one measure: the baby's points, the WHO curves around them, and
// the latest percentile. Shared by the web and the phone app, which only draw it.
import { ageOf, CHART_CURVES, GROWTH_MAX_MONTHS, percentile, valueAtZ, type Baby, type Entry, type GrowthMeasure } from '../../shared/care.js';
import type { Curve } from './chart-math.js';

const FIELD: Record<GrowthMeasure, 'weightKg' | 'lengthCm' | 'headCm'> = { weight: 'weightKg', length: 'lengthCm', head: 'headCm' };

export interface GrowthPointOf { e: Entry; months: number; value: number }

export interface GrowthSeries {
  points: GrowthPointOf[];
  curves: Curve[];
  maxMonths: number;
  latest: GrowthPointOf | undefined;
  /** The latest point's percentile, when the baby's sex is known. */
  pct: number | null;
}

/** `growth` is the baby's growth records, oldest first. */
export function growthSeries(baby: Baby, growth: Entry[], measure: GrowthMeasure): GrowthSeries {
  const field = FIELD[measure];
  const points = growth
    .map((e) => ({ e, months: ageOf(baby.birthDate, e.at).exactMonths, value: (e.data as unknown as Record<string, number | undefined>)[field] }))
    .filter((p): p is GrowthPointOf => p.value !== undefined && p.months <= GROWTH_MAX_MONTHS);
  const age = ageOf(baby.birthDate);
  const maxMonths = Math.min(GROWTH_MAX_MONTHS, Math.max(6, Math.ceil((Math.max(age.exactMonths, ...points.map((p) => p.months)) + 2) / 3) * 3));
  const curves: Curve[] = baby.sex
    ? CHART_CURVES.map(({ p, z }) => {
      const pts: { months: number; value: number }[] = [];
      for (let m = 0; m <= maxMonths + 1e-9; m += 0.5) {
        const v = valueAtZ(measure, baby.sex!, m, z);
        if (v !== null) pts.push({ months: m, value: v });
      }
      return { p, points: pts };
    })
    : [];
  const latest = points[points.length - 1];
  const pct = latest && baby.sex ? percentile(measure, baby.sex, latest.months, latest.value) : null;
  return { points, curves, maxMonths, latest, pct };
}
