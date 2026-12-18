import { describe, expect, it } from 'vitest';
import type { Entry, EntryData } from '../src/shared/care';
import { summarize } from '../src/shared/care';
import { addDays, periodRange, startOfDay } from '../src/shared/periods';
import { en } from '../src/client/i18n/en';
import { DEFAULT_LAYOUT, moveGadget, normalizeLayout } from '../src/client/lib/home';
import { detailRows, report, weekChart } from '../src/client/lib/report';
import { growthSeries } from '../src/client/lib/growth-series';

const entry = (at: number, data: EntryData, end: number | null = null): Entry => ({ id: `${at}${data.type}`, babyId: 'b', at, end, data, by: null, updatedAt: at });
const same = (x: string | number) => String(x);
const noon = (daysAgo: number) => addDays(startOfDay(Date.now()), -daysAgo) + 12 * 3600_000;
const feed = (at: number) => entry(at, { type: 'feed', kind: 'bottle', ml: 100, milk: 'formula' });

describe('report', () => {
  const today = startOfDay(Date.now());
  const range = periodRange('week', today);
  const list = [feed(noon(0)), feed(noon(1)), feed(noon(1) + 3600_000), feed(noon(2))];

  it('keeps the records inside the period, one list per day', () => {
    const r = report([...list, feed(noon(30))], range, today, 'week');
    expect(r.list.length).toBeLessThanOrEqual(4);
    expect(r.days).toHaveLength(7);
    expect(r.days.reduce((n, d) => n + d.list.length, 0)).toBe(r.list.length);
  });
  it('leaves today out of the averages once there are other days, and has no average for a single day', () => {
    const wide = periodRange('month', today);
    const r = report(list, wide, today, 'month');
    expect(r.avgDays).toBe(2); // yesterday and the day before; today is not over
    const one = report(list, periodRange('day', today), today, 'day');
    expect(one.avgDays).toBe(0);
  });
  it('lists only the rows that have something, with the average beside them', () => {
    const r = report(list, periodRange('month', today), today, 'month');
    const rows = detailRows(r.list, r.totals, r.avgOf, r.avgDays, en, same);
    expect(rows.map((x) => x.label)).toContain(en.hub.today.feeds);
    expect(rows.find((x) => x.label === en.hub.reports.pumps)).toBeUndefined();
    expect(rows.find((x) => x.first)!.tone).toBe('feed');
  });
});

describe('weekChart', () => {
  it('makes a column for each of the seven days with the metric asked for', () => {
    const week = summarize([feed(noon(0)), feed(noon(0) + 1000)], 7);
    const c = weekChart(week, 'feeds', en, 'en', same);
    expect(c.data).toHaveLength(7);
    expect(c.data[6]!.value).toBe(2);
    expect(c.tone).toBe('feed');
  });
});

describe('growthSeries', () => {
  const baby = { id: 'b', createdAt: 0, name: 'Juniper', birthDate: new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10), sex: 'girl' as const, province: null };
  const weigh = (daysAgo: number, kg: number) => entry(noon(daysAgo), { type: 'growth', weightKg: kg });
  it('has the baby\'s points, the WHO curves and a percentile', () => {
    const s = growthSeries(baby, [weigh(30, 4.2), weigh(1, 5.1)], 'weight');
    expect(s.points).toHaveLength(2);
    expect(s.curves.map((c) => c.p)).toEqual([3, 15, 50, 85, 97]);
    expect(s.pct).not.toBeNull();
  });
  it('has no curves without the baby\'s sex, and skips records of another measure', () => {
    const s = growthSeries({ ...baby, sex: null }, [weigh(1, 5.1)], 'length');
    expect(s.curves).toEqual([]);
    expect(s.points).toEqual([]);
    expect(s.pct).toBeNull();
  });
});

describe('home layout', () => {
  it('drops what it does not know and adds what is new', () => {
    const l = normalizeLayout({ order: ['week', 'bogus', 'quick'], hidden: ['nope', 'nap'], hiddenTiles: ['feed', 'x'] });
    expect(l.order.slice(0, 2)).toEqual(['week', 'quick']);
    expect(new Set(l.order).size).toBe(DEFAULT_LAYOUT.order.length);
    expect(l.hidden).toEqual(['nap']);
    expect(l.hiddenTiles).toEqual(['feed']);
  });
  it('moves a section one place and stops at the ends', () => {
    expect(moveGadget(['quick', 'since', 'totals'], 'since', -1)).toEqual(['since', 'quick', 'totals']);
    expect(moveGadget(['quick', 'since'], 'quick', -1)).toEqual(['quick', 'since']);
  });
});
