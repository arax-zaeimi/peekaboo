// Totals, report periods and the home screen's saved layout.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, GADGETS, moveGadget, normalizeLayout } from '../src/client/lib/home.js';
import { summarize, totalsOf, type Entry } from '../src/shared/care.js';
import { addDays, daysIn, periodRange } from '../src/shared/periods.js';

// A time zone with daylight saving, so the clock changes are exercised wherever the tests run.
const zone = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

const at = (month: number, day: number, hour = 12) => new Date(2027, month - 1, day, hour).getTime();
let id = 0;
const e = (when: number, data: Entry['data'], minutes?: number): Entry =>
  ({ id: String(++id), babyId: 'b', at: when, end: minutes === undefined ? null : when + minutes * 60_000, data, by: null, updatedAt: when });

describe('totals', () => {
  it('adds up every kind of record', () => {
    const t = totalsOf([
      e(at(3, 1), { type: 'feed', kind: 'breast', side: 'left' }, 20),
      e(at(3, 1), { type: 'feed', kind: 'bottle', ml: 90, milk: 'formula' }),
      e(at(3, 1), { type: 'feed', kind: 'bottle', ml: 60, milk: 'breast' }),
      e(at(3, 1), { type: 'feed', kind: 'solids' }),
      e(at(3, 1), { type: 'pump', ml: 80 }),
      e(at(3, 1), { type: 'pump', ml: 100 }),
      e(at(3, 1), { type: 'sleep' }, 45),
      e(at(3, 1), { type: 'sleep' }, 90),
      e(at(3, 1), { type: 'diaper', wet: true, dirty: true }),
      e(at(3, 1), { type: 'diaper', wet: true, dirty: false }),
      e(at(3, 1), { type: 'temp', celsius: 37.2 }),
      e(at(3, 1), { type: 'temp', celsius: 38.1 }),
      e(at(3, 1), { type: 'med', name: 'Acetaminophen' }),
      e(at(3, 1), { type: 'note', text: 'hi' }),
    ]);
    expect(t).toMatchObject({
      feeds: 4, breastFeeds: 1, breastMin: 20, bottleFeeds: 2, bottleMl: 150, formulaMl: 90, solids: 1,
      pumps: 2, pumpMl: 180, sleeps: 2, sleepMin: 135, longestSleepMin: 90, diapers: 2, wet: 2, dirty: 1,
      temps: 2, maxTemp: 38.1, meds: 1, notes: 1,
    });
  });

  it('counts a running timer without adding time', () => {
    expect(totalsOf([e(at(3, 1), { type: 'sleep' })])).toMatchObject({ sleeps: 1, sleepMin: 0, maxTemp: null });
  });

  it('keeps every calendar day when the clocks change', () => {
    // Clocks went forward on 14 March 2027: that day is 23 hours long.
    const days = summarize([e(at(3, 13, 23), { type: 'pump', ml: 50 })], 7, at(3, 16, 0));
    expect(days.map((d) => d.day)).toEqual(['2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16']);
    expect(days[3]!.pumpMl).toBe(50);
  });
});

describe('report periods', () => {
  it('finds days, Sunday weeks and calendar months', () => {
    expect(periodRange('day', at(3, 14, 23))).toEqual({ from: at(3, 14, 0), to: at(3, 15, 0) });
    expect(periodRange('week', at(3, 17))).toEqual({ from: at(3, 14, 0), to: at(3, 21, 0) });
    expect(periodRange('week', at(3, 14))).toEqual({ from: at(3, 14, 0), to: at(3, 21, 0) });
    expect(periodRange('month', at(2, 28))).toEqual({ from: at(2, 1, 0), to: at(3, 1, 0) });
    expect(daysIn(periodRange('month', at(3, 31)))).toHaveLength(31);
    expect(addDays(at(3, 13, 0), 2)).toBe(at(3, 15, 0));
  });

  it('uses Persian months and Saturday weeks for Persian readers', () => {
    // 21 March 2027 is 1 Farvardin, the Persian new year; Farvardin has 31 days.
    const month = periodRange('month', at(3, 30), 'persian');
    expect(month).toEqual({ from: at(3, 21, 0), to: at(4, 21, 0) });
    expect(periodRange('month', at(3, 21, 0), 'persian')).toEqual(month);
    expect(periodRange('month', addDays(month.from, -1), 'persian').to).toBe(month.from);
    expect(periodRange('week', at(3, 17), 'persian')).toEqual({ from: at(3, 13, 0), to: at(3, 20, 0) });
  });
});

describe('home layout', () => {
  it('starts with everything, and survives old or broken settings', () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout('nonsense')).toEqual(DEFAULT_LAYOUT);
    const l = normalizeLayout({ order: ['timeline', 'gone', 'timeline'], hidden: ['week', 7], hiddenTiles: ['pump', 'x'] });
    expect(l.order).toEqual(['timeline', ...GADGETS.filter((g) => g !== 'timeline')]);
    expect(l.hidden).toEqual(['week']);
    expect(l.hiddenTiles).toEqual(['pump']);
  });

  it('moves a section, but not past either end', () => {
    const order = [...GADGETS];
    expect(moveGadget(order, 'since', -1).slice(0, 2)).toEqual(['since', 'quick']);
    expect(moveGadget(order, 'quick', -1)).toEqual(order);
    expect(moveGadget(order, 'timeline', 1)).toEqual(order);
  });
});
