import { describe, expect, it } from 'vitest';
import type { Baby, Entry } from '../src/shared/care.js';
import { totalsOf } from '../src/shared/care.js';
import { shotStatuses, type Plan } from '../src/shared/pets.js';
import { timeScale } from '../src/client/lib/chart-math.js';
import { en } from '../src/client/i18n/en.js';
import { fa } from '../src/client/i18n/fa.js';
import { buildPetEntry, buildPlan, petDefaults, petFields, planDefaults, planFields, planFormFrom } from '../src/client/lib/pet-form.js';
import { flagText, petAge, petSnapshot, petTiles, planLine, sitterCard } from '../src/client/lib/pet-view.js';

const id = (x: string) => x.padEnd(22, 'x');
const digits = (x: string | number) => String(x);
const NOW = new Date(2026, 5, 15, 15, 0, 0).getTime();

const biscuit: Baby = {
  id: id('pet'), createdAt: 0, name: 'Biscuit', birthDate: '2022-06-01', sex: 'boy', province: null, kind: 'pet', birthApprox: true,
  pet: {
    species: 'dog', breed: 'Beagle', fixed: true, microchip: '985112003456789',
    vet: { name: 'Contoso Vet', phone: '555-0100' }, emergencyVet: { name: 'Northwind Animal ER', phone: '555-0199' },
    health: 'Allergic to chicken.', routine: '1 cup of kibble at 7 am and 6 pm.', sitter: 'Afraid of thunder.',
  },
};

describe('pet record forms', () => {
  it('builds each record from what was typed, and refuses what is incomplete', () => {
    const v = (type: Parameters<typeof petDefaults>[0], over: Record<string, string | boolean | string[]>) => ({ ...petDefaults(type), ...over });
    expect(buildPetEntry('meal', v('meal', { food: ' Kibble ', grams: '120,5' }))).toEqual({ type: 'meal', kind: 'meal', ate: 'all', food: 'Kibble', grams: 121, note: undefined });
    // A treat has no amount and always counts as eaten.
    const treat = buildPetEntry('meal', v('meal', { kind: 'treat', ate: 'none', grams: '50' }));
    expect(treat).toMatchObject({ kind: 'treat', ate: 'all' });
    expect(treat).not.toHaveProperty('grams');
    expect(buildPetEntry('potty', v('potty', { pee: false, poop: false }))).toBeNull();
    expect(buildPetEntry('potty', v('potty', { pee: true, poop: false, stool: 'watery' }))).toMatchObject({ pee: true, poop: false, stool: undefined });
    expect(buildPetEntry('potty', v('potty', { pee: false, poop: true, stool: 'watery' }))).toMatchObject({ poop: true, stool: 'watery' });
    expect(buildPetEntry('symptom', v('symptom', {}))).toBeNull();
    expect(buildPetEntry('symptom', v('symptom', { signs: ['vomiting', 'nope'], severity: 'moderate' }))).toMatchObject({ signs: ['vomiting'], severity: 'moderate' });
    expect(buildPetEntry('weight', v('weight', { kg: '12,456', bcs: '5' }))).toMatchObject({ kg: 12.46, bcs: 5 });
    expect(buildPetEntry('weight', v('weight', { kg: '12', bcs: '12' }))).toMatchObject({ kg: 12, bcs: undefined });
    expect(buildPetEntry('weight', v('weight', { kg: '' }))).toBeNull();
    expect(buildPetEntry('vet', v('vet', { reason: '' }))).toBeNull();
    expect(buildPetEntry('vet', v('vet', { reason: 'Yearly check', cost: '85,5' }))).toMatchObject({ reason: 'Yearly check', cost: 85.5 });
    expect(buildPetEntry('shot', v('shot', { key: 'rabies', dueAgain: '2027-06-01' }))).toMatchObject({ key: 'rabies', dueAgain: '2027-06-01' });
    // A dose or task keeps the plan it was done for.
    expect(buildPetEntry('med', v('med', { name: 'Apoquel' }), id('plan'))).toMatchObject({ type: 'med', plan: id('plan') });
    expect(buildPetEntry('groom', v('groom', { task: 'nails' }), id('plan'))).toMatchObject({ task: 'nails', plan: id('plan') });
  });

  it('asks only for what fits the answers so far', () => {
    const ids = (type: Parameters<typeof petDefaults>[0], over = {}) => petFields(type, { ...petDefaults(type), ...over }, en, 'dog').map((f) => f.id);
    expect(ids('meal')).toContain('grams');
    expect(ids('meal', { kind: 'treat' })).not.toContain('grams');
    expect(ids('meal', { kind: 'treat' })).not.toContain('ate');
    expect(ids('potty')).not.toContain('stool');
    expect(ids('potty', { poop: true })).toContain('stool');
    const shots = petFields('shot', petDefaults('shot'), en, 'cat').find((f) => f.id === 'key');
    expect(shots?.kind === 'choice' && shots.options.map((o) => o.value)).toEqual(['rabies', 'fvrcp', 'felv', 'other']);
  });
});

describe('repeating care forms', () => {
  it('starts each kind sensibly and builds plans the server accepts', () => {
    const med = { ...planDefaults('med', '2026-06-15'), name: 'Apoquel', dose: '1 tablet' };
    expect(buildPlan(med, en)).toMatchObject({ kind: 'med', every: { n: 1, unit: 'day' }, times: ['08:00', '20:00'], start: '2026-06-15' });
    expect(buildPlan({ ...med, times: [] }, en)).toBeNull();
    expect(buildPlan({ ...med, freq: 'every', n: '2', unit: 'day' }, en)).toMatchObject({ every: { n: 2, unit: 'day' }, times: undefined });
    expect(buildPlan({ ...med, name: '' }, en)).toBeNull();

    const flea = { ...planDefaults('prevent', '2026-06-15'), name: 'Flea and tick' };
    expect(buildPlan(flea, en)).toMatchObject({ every: { n: 1, unit: 'month' }, dose: undefined, end: undefined });
    expect(buildPlan({ ...flea, n: '0' }, en)).toBeNull();
    expect(buildPlan({ ...flea, n: '99' }, en)).toBeNull();

    // A task takes its name from the task, unless it is "other".
    const nails = { ...planDefaults('task', '2026-06-15'), task: 'nails' };
    expect(buildPlan(nails, en)).toMatchObject({ name: 'Nail trim', task: 'nails', every: { n: 3, unit: 'week' } });
    expect(buildPlan({ ...nails, task: 'other' }, en)).toBeNull();
  });

  it('shows times only for a daily medicine, and round-trips a saved plan', () => {
    const ids = (v: ReturnType<typeof planDefaults>) => planFields(v, en).map((f) => f.id);
    expect(ids(planDefaults('med', '2026-06-15'))).toContain('times');
    expect(ids(planDefaults('med', '2026-06-15'))).not.toContain('n');
    expect(ids(planDefaults('prevent', '2026-06-15'))).toEqual(expect.arrayContaining(['n', 'unit']));
    expect(ids(planDefaults('prevent', '2026-06-15'))).not.toContain('times');
    const saved = buildPlan({ ...planDefaults('med', '2026-06-15'), name: 'Apoquel', end: '2026-06-30' }, en)!;
    expect(buildPlan(planFormFrom(saved), en)).toEqual(saved);
  });
});

describe('what the pet screens show', () => {
  const entry = (data: Entry['data'], at: number, end: number | null = at): Entry => ({ id: id(String(at) + data.type), babyId: biscuit.id, at, end, data, by: null, updatedAt: at });

  it('picks the last meal, bathroom visit and walk, and the walk still running', () => {
    const list = [
      entry({ type: 'meal', kind: 'treat', ate: 'all' }, NOW - 1000),
      entry({ type: 'meal', kind: 'meal', ate: 'all' }, NOW - 5000),
      entry({ type: 'potty', pee: true, poop: false }, NOW - 9000),
      entry({ type: 'walk' }, NOW - 20_000, NOW - 10_000),
      entry({ type: 'walk' }, NOW - 500, null),
    ];
    const s = petSnapshot(list, NOW - 60_000);
    expect(s.lastMeal?.at).toBe(NOW - 5000);
    expect(s.lastPotty?.at).toBe(NOW - 9000);
    expect(s.lastWalk?.at).toBe(NOW - 20_000);
    expect(s.runningWalk?.at).toBe(NOW - 500);
  });

  it('shows the main tiles always and the rest only when there is something', () => {
    const none = petTiles(totalsOf([]), en, digits).map((x) => x.key);
    expect(none).toEqual(['meal', 'walk', 'potty']);
    const day = totalsOf([
      entry({ type: 'meal', kind: 'meal', ate: 'none' }, NOW), entry({ type: 'symptom', signs: ['vomiting'], severity: 'mild' }, NOW),
      entry({ type: 'walk' }, NOW, NOW + 30 * 60_000),
    ]);
    const tiles = petTiles(day, en, digits);
    expect(tiles.map((x) => x.key)).toEqual(['meal', 'walk', 'potty', 'symptom']);
    expect(tiles[0]).toMatchObject({ value: '1', sub: '1 not eaten' });
    expect(tiles[1]!.value).toBe('30 min');
  });

  it('words warnings by pet, and always in both languages', () => {
    expect(flagText({ id: 'urgent-sign', level: 'urgent', sign: 'straining' }, en, 'cat', digits)).toMatch(/blockage/);
    expect(flagText({ id: 'urgent-sign', level: 'urgent', sign: 'straining' }, en, 'dog', digits)).not.toMatch(/blockage/);
    expect(flagText({ id: 'weight-loss', level: 'watch', pct: -6.7 }, en, 'dog', digits)).toBe('Weight is down 6.7% lately. Tell your vet.');
    expect(flagText({ id: 'not-eating', level: 'watch' }, en, 'cat', digits)).toMatch(/Cats/);
    for (const m of [en, fa]) {
      for (const sign of ['straining', 'breathing', 'swollen-belly', 'ate-toxin', 'seizure'] as const) {
        expect(flagText({ id: 'urgent-sign', level: 'urgent', sign }, m, 'dog', digits).length).toBeGreaterThan(10);
      }
    }
    // Persian digits come from the digits function, not the text.
    expect(flagText({ id: 'vomiting-many', level: 'urgent', n: 4 }, fa, 'dog', (x) => `<${x}>`)).toContain('<');
  });

  it('describes repeating care', () => {
    const p = (data: Partial<Plan['data']>): Plan['data'] => ({ kind: 'med', name: 'x', every: { n: 1, unit: 'day' }, start: '2026-06-01', ...data });
    expect(planLine(p({ times: ['08:00', '20:00'], end: '2026-06-30' }), en, 'en', digits)).toMatch(/^Every day at 08:00, 20:00 · until /);
    expect(planLine(p({ every: { n: 1, unit: 'month' } }), en, 'en', digits)).toBe('Every month');
    expect(planLine(p({ every: { n: 3, unit: 'week' } }), en, 'en', digits)).toBe('Every 3 weeks');
  });

  it('writes an age for a young pet in days or weeks, and for an old one in years', () => {
    expect(petAge('2026-06-10', en, NOW)).toBe('5 days');
    expect(petAge('2026-05-20', en, NOW)).toBe('3 weeks');
    expect(petAge('2022-06-01', en, NOW)).toBe('4 years');
  });
});

describe('the sitter card', () => {
  const plans: Plan[] = [
    { id: id('a'), babyId: biscuit.id, createdAt: 0, data: { kind: 'med', name: 'Apoquel', dose: '1 tablet', every: { n: 1, unit: 'day' }, times: ['08:00', '20:00'], start: '2026-06-01' } },
    { id: id('b'), babyId: biscuit.id, createdAt: 0, data: { kind: 'med', name: 'Antibiotic', every: { n: 1, unit: 'day' }, times: ['08:00'], start: '2026-05-01', end: '2026-05-10' } },
  ];
  const shot = (key: 'rabies', dueAgain: string): Entry => ({ id: id('s'), babyId: biscuit.id, at: NOW - 86_400_000 * 300, end: null, data: { type: 'shot', key, dueAgain }, by: null, updatedAt: 0 });

  it('puts everything a sitter or an emergency vet needs on one page', () => {
    const card = sitterCard({ pet: biscuit, weightKg: 12.4, plans, shots: shotStatuses('dog', [shot('rabies', '2027-04-01')], NOW), permission: false, now: NOW }, en, 'en', digits);
    expect(card.title).toBe('Biscuit: care card');
    expect(card.sections.map((s) => s.title)).toEqual(['About', 'Food and routine', 'Medicine and care', 'Health', 'Vets and emergencies', 'Good to know']);
    for (const must of ['Dog', 'Beagle', '4 years', '(age is a guess)', '12.4 kg', '985112003456789', '1 cup of kibble', 'Apoquel 1 tablet', 'Allergic to chicken', 'Rabies', 'Contoso Vet: 555-0100', 'Emergency vet: Northwind Animal ER: 555-0199', 'Afraid of thunder']) {
      expect(card.text).toContain(must);
    }
    // A finished course of medicine is left off.
    expect(card.text).not.toContain('Antibiotic');
    expect(card.text).not.toContain('give permission');
  });

  it('adds the owner\'s permission only when asked, and leaves out empty sections', () => {
    const bare: Baby = { ...biscuit, pet: { species: 'cat' } };
    const card = sitterCard({ pet: bare, plans: [], shots: [], permission: true, now: NOW }, en, 'en', digits);
    expect(card.sections.map((s) => s.title)).toEqual(['About', 'Vets and emergencies', 'Good to know']);
    expect(card.text).toContain('I give permission for Biscuit to be taken to a vet in an emergency');
  });
});

describe('the weight chart', () => {
  it('fits weigh-ins into the box, with today at the right edge', () => {
    const pts = [{ at: NOW - 90 * 86_400_000, value: 12 }, { at: NOW - 30 * 86_400_000, value: 12.6 }, { at: NOW, value: 13.1 }];
    const s = timeScale(pts, NOW, 320, 200);
    expect(s.x(NOW)).toBeCloseTo(s.left + s.plotW, 5);
    expect(s.x(pts[0]!.at)).toBeCloseTo(s.left, 5);
    expect(s.y(13.1)).toBeLessThan(s.y(12));
    expect(s.yTicks.length).toBeGreaterThan(1);
    // A single weigh-in still gets a sensible, non-flat chart.
    const one = timeScale([{ at: NOW, value: 5 }], NOW, 320, 200);
    expect(Number.isFinite(one.y(5))).toBe(true);
  });
});
