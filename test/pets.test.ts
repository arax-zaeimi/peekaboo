import { describe, expect, it } from 'vitest';
import type { Entry, EntryData } from '../src/shared/care.js';
import { isTimed, totalsOf } from '../src/shared/care.js';
import { addEvery, dueNow, petWatch, planNext, shotStatuses, weightChange, weightPoints, type Plan, type PlanData } from '../src/shared/pets.js';

const H = 3_600_000, D = 24 * H;
// A fixed local afternoon, so "today" and the times of day are the same everywhere.
const NOW = new Date(2026, 5, 15, 15, 0, 0).getTime();
const at = (days: number, hour = 12) => { const d = new Date(NOW); d.setDate(d.getDate() - days); d.setHours(hour, 0, 0, 0); return d.getTime(); };

let n = 0;
const entry = (data: EntryData, when: number): Entry => ({ id: `e${n++}`.padEnd(22, 'x'), babyId: 'b'.repeat(22), at: when, end: when, data, by: null, updatedAt: when });
const plan = (data: Partial<PlanData>): Plan => ({
  id: `p${n++}`.padEnd(22, 'x'), babyId: 'b'.repeat(22), createdAt: 0,
  data: { kind: 'med', name: 'Apoquel', every: { n: 1, unit: 'day' }, start: '2026-06-01', ...data },
});
const done = (p: Plan, when: number): Entry => entry({ type: 'med', name: p.data.name, plan: p.id }, when);

describe('records for pets', () => {
  it('counts what a pet did in a day', () => {
    const t = totalsOf([
      entry({ type: 'meal', kind: 'meal', ate: 'all' }, at(0, 7)),
      entry({ type: 'meal', kind: 'meal', ate: 'none' }, at(0, 18)),
      entry({ type: 'meal', kind: 'treat', ate: 'all' }, at(0, 9)),
      entry({ type: 'potty', pee: true, poop: true }, at(0, 8)),
      entry({ type: 'water', amount: 'more' }, at(0, 8)),
      { ...entry({ type: 'walk' }, at(0, 8)), end: at(0, 8) + 40 * 60_000 },
    ]);
    expect(t).toMatchObject({ meals: 2, mealsSkipped: 1, treats: 1, pees: 1, poops: 1, drinks: 1, walks: 1, walkMin: 40 });
    // A walk can run as a timer; a meal cannot.
    expect(isTimed({ type: 'walk' })).toBe(true);
    expect(isTimed({ type: 'meal', kind: 'meal', ate: 'all' })).toBe(false);
  });
});

describe('repeating care', () => {
  it('adds months by the calendar and stays inside short months', () => {
    expect(new Date(addEvery(new Date(2026, 0, 31).getTime(), { n: 1, unit: 'month' })).getDate()).toBe(28);
    expect(new Date(addEvery(new Date(2026, 0, 31).getTime(), { n: 1, unit: 'month' })).getMonth()).toBe(1);
    expect(new Date(addEvery(new Date(2026, 1, 28).getTime(), { n: 1, unit: 'year' })).getFullYear()).toBe(2027);
    expect(new Date(addEvery(new Date(2026, 5, 1).getTime(), { n: 2, unit: 'week' })).getDate()).toBe(15);
  });

  it('lists each dose of the day and marks the ones given', () => {
    const p = plan({ times: ['08:00', '20:00'] });
    const before = dueNow([p], [], NOW);
    expect(before.map((d) => d.status)).toEqual(['overdue', 'upcoming']);
    const after = dueNow([p], [done(p, at(0, 8))], NOW);
    expect(after.map((d) => d.status)).toEqual(['upcoming', 'done']);
    // Yesterday's doses do not count for today.
    expect(dueNow([p], [done(p, at(1, 8)), done(p, at(1, 20))], NOW).map((d) => d.status)).toEqual(['overdue', 'upcoming']);
  });

  it('works out when a monthly treatment is next due', () => {
    const p = plan({ kind: 'prevent', name: 'Flea and tick', every: { n: 1, unit: 'month' }, start: '2026-01-01' });
    // Never given: due since its start date.
    expect(dueNow([p], [], NOW)[0]).toMatchObject({ status: 'overdue' });
    // Given 20 days ago: not due for another 10 days, so not listed yet.
    expect(dueNow([p], [done(p, at(20))], NOW)).toEqual([]);
    // Given 29 days ago: due tomorrow, shown as coming up.
    expect(dueNow([p], [done(p, at(29))], NOW)[0]).toMatchObject({ status: 'upcoming' });
    // Given a month and a day ago: overdue. Given today: done.
    expect(dueNow([p], [done(p, at(32))], NOW)[0]).toMatchObject({ status: 'overdue' });
    expect(dueNow([p], [done(p, at(0, 9))], NOW)[0]).toMatchObject({ status: 'done' });
    expect(planNext(p, [done(p, at(20))], NOW).next).toBe(new Date(addEvery(at(20), p.data.every)).setHours(0, 0, 0, 0));
  });

  it('stops a course of medicine after its last day and waits for its first', () => {
    const ended = plan({ times: ['08:00'], end: '2026-06-10' });
    expect(dueNow([ended], [], NOW)).toEqual([]);
    const later = plan({ times: ['08:00'], start: '2026-06-18' });
    expect(dueNow([later], [], NOW)[0]).toMatchObject({ status: 'upcoming' });
    const far = plan({ times: ['08:00'], start: '2026-07-30' });
    expect(dueNow([far], [], NOW)).toEqual([]);
    expect(planNext(ended, [], NOW).next).toBeNull();
  });

  it('ignores a record made for another plan', () => {
    const a = plan({ kind: 'prevent', name: 'A', every: { n: 1, unit: 'month' } });
    const b = plan({ kind: 'prevent', name: 'B', every: { n: 1, unit: 'month' } });
    expect(dueNow([a], [done(b, at(0, 9))], NOW)[0]).toMatchObject({ status: 'overdue' });
  });
});

describe('shots', () => {
  it('shows core shots never recorded, and the next due date of the rest', () => {
    const shot = (key: 'rabies' | 'bordetella', dueAgain: string | undefined, when: number) => entry({ type: 'shot', key, dueAgain }, when);
    const list = shotStatuses('dog', [shot('rabies', '2026-06-01', at(300)), shot('bordetella', '2026-06-30', at(150))], NOW);
    expect(list.map((s) => [s.key, s.state])).toEqual([['rabies', 'overdue'], ['bordetella', 'soon'], ['dhpp', 'none']]);
    const ok = shotStatuses('cat', [shot('rabies', '2027-06-01', at(10))], NOW);
    expect(ok.find((s) => s.key === 'rabies')!.state).toBe('ok');
    // An unrecorded optional shot is not a gap.
    expect(shotStatuses('dog', [], NOW).map((s) => s.key)).toEqual(['rabies', 'dhpp']);
  });
});

describe('weight', () => {
  const kgs = (...rows: [number, number][]) => weightPoints(rows.map(([days, kg]) => entry({ type: 'weight', kg }, at(days))));
  it('compares the latest weight with one from about that long before', () => {
    expect(weightChange(kgs([60, 30], [30, 29], [0, 27.9]), 30)).toBe(-3.8);
    expect(weightChange(kgs([0, 5]), 30)).toBeNull();
    // Nothing close to 30 days before: nothing to say.
    expect(weightChange(kgs([4, 10], [0, 11]), 30)).toBeNull();
  });
});

describe('early warnings', () => {
  const adult = '2022-01-01', puppy = '2026-03-01';
  const sym = (signs: ('vomiting' | 'diarrhea' | 'straining' | 'low-energy' | 'ate-toxin')[], when: number, severity: 'mild' | 'severe' = 'mild') => entry({ type: 'symptom', signs, severity }, when);
  const ids = (r: ReturnType<typeof petWatch>) => r.map((f) => f.id);

  it('says nothing when all is well', () => {
    expect(petWatch(adult, [entry({ type: 'meal', kind: 'meal', ate: 'all' }, at(0, 8))], [], NOW)).toEqual([]);
  });

  it('puts emergencies first, whatever else is going on', () => {
    const r = petWatch(adult, [sym(['low-energy'], at(1, 9)), sym(['low-energy'], at(0, 9)), sym(['straining'], NOW - H)], [], NOW);
    expect(r[0]).toMatchObject({ id: 'urgent-sign', level: 'urgent', sign: 'straining' });
    expect(ids(r)).toContain('low-energy');
    expect(petWatch(adult, [sym(['ate-toxin'], NOW - 30 * H)], [], NOW)).toEqual([]);
    expect(ids(petWatch(adult, [sym(['low-energy'], NOW - H, 'severe')], [], NOW))).toEqual(['severe']);
  });

  it('spots repeated vomiting, loose stools and skipped meals', () => {
    expect(petWatch(adult, [sym(['vomiting'], NOW - H), sym(['vomiting'], NOW - 3 * H), sym(['vomiting'], NOW - 5 * H)], [], NOW)[0]).toMatchObject({ id: 'vomiting-many', n: 3 });
    expect(ids(petWatch(adult, [sym(['vomiting'], at(3, 9)), sym(['vomiting'], at(0, 9))], [], NOW))).toEqual(['vomiting-days']);
    expect(ids(petWatch(adult, [sym(['diarrhea'], at(2, 9)), entry({ type: 'potty', pee: false, poop: true, stool: 'watery' }, at(0, 9))], [], NOW))).toEqual(['diarrhea']);
    const skipped = [entry({ type: 'meal', kind: 'meal', ate: 'none' }, at(0, 7)), entry({ type: 'meal', kind: 'meal', ate: 'none' }, at(1, 18))];
    expect(ids(petWatch(adult, skipped, [], NOW))).toEqual(['not-eating']);
    // One skipped meal is not a pattern.
    expect(petWatch(adult, skipped.slice(0, 1), [], NOW)).toEqual([]);
  });

  it('notices drinking more and temperature', () => {
    const more = [1, 2, 3].map((d) => entry({ type: 'water', amount: 'more' }, at(d, 9)));
    expect(ids(petWatch(adult, more, [], NOW))).toEqual(['drinking-more']);
    expect(ids(petWatch(adult, [entry({ type: 'temp', celsius: 39.7 }, NOW - H)], [], NOW))).toEqual(['fever']);
    expect(petWatch(adult, [entry({ type: 'temp', celsius: 41 }, NOW - H)], [], NOW)[0]).toMatchObject({ id: 'temp-extreme', level: 'urgent' });
    expect(petWatch(adult, [entry({ type: 'temp', celsius: 38.6 }, NOW - H)], [], NOW)).toEqual([]);
  });

  it('flags weight loss in an adult, but not a growing puppy', () => {
    const points = weightPoints([entry({ type: 'weight', kg: 30 }, at(30)), entry({ type: 'weight', kg: 28 }, at(0))]);
    expect(petWatch(adult, [], points, NOW)[0]).toMatchObject({ id: 'weight-loss', level: 'watch', pct: -6.7 });
    expect(petWatch(puppy, [], points, NOW)).toEqual([]);
  });
});
