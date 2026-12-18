import { describe, expect, it } from 'vitest';
import type { Baby, Entry, EntryData } from '../src/shared/care.js';
import type { Plan } from '../src/shared/pets.js';
import { petSummary } from '../src/server/ai.js';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 18, 16);
const PET: Baby = {
  id: 'p1', createdAt: 0, name: 'Biscuit', birthDate: '2021-03-14', sex: 'girl', province: null, kind: 'pet',
  pet: { species: 'dog', breed: 'Labrador', fixed: true, vet: { name: 'Northwind Animal Clinic', phone: '555-0100' }, health: 'Allergic to chicken', routine: 'Kibble at 7', sitter: 'Afraid of thunder', microchip: '123456789' },
};
let n = 0;
const entry = (ago: number, data: EntryData): Entry => ({ id: `e${n++}`, babyId: 'p1', at: NOW - ago, end: null, data, by: 'Phone', updatedAt: NOW });

describe('pet summary for smart insights', () => {
  const recent = [
    entry(2 * DAY, { type: 'symptom', signs: ['vomiting'], severity: 'mild', note: 'ate grass at Contoso Park' }),
    entry(DAY, { type: 'symptom', signs: ['vomiting', 'low-energy'], severity: 'mild' }),
    entry(DAY, { type: 'water', amount: 'more' }),
    entry(0, { type: 'meal', kind: 'meal', ate: 'all', food: 'Brand X', note: 'private' }),
    entry(0, { type: 'potty', pee: false, poop: true, stool: 'watery' }),
  ];
  const weights = [entry(100 * DAY, { type: 'weight', kg: 25, bcs: 5 }), entry(3 * DAY, { type: 'weight', kg: 26, bcs: 6 })];
  const shots = [entry(300 * DAY, { type: 'shot', key: 'rabies', dueAgain: '2027-01-10' })];
  const plans: Plan[] = [{ id: 'pl1', babyId: 'p1', createdAt: 0, data: { kind: 'prevent', name: 'Heartworm', every: { n: 1, unit: 'month' }, start: '2026-10-01' } }];
  const s = petSummary(PET, recent, weights, shots, plans, [], NOW);

  it('tells the provider what a vet would ask, and nothing that identifies the pet or the family', () => {
    expect(s).toMatchObject({ species: 'dog', breed: 'Labrador', sex: 'female', spayedOrNeutered: true, waterMoreThanUsualLast7Days: 1, looseOrBloodyStoolsLast7Days: 1 });
    expect(s.signsLast7Days).toEqual({ vomiting: 2, 'low-energy': 1 });
    expect(s.weight).toMatchObject({ kg: 26, bodyScoreOf9: 6 });
    expect(s.earlyWarnings).toContain('vomiting-days');
    expect(s.shots.find((x) => x.shot === 'rabies')).toBeTruthy();
    expect(s.repeatingCareOverdue).toBe(1);
    expect(s.last7Days).toHaveLength(7);
    const text = JSON.stringify(s);
    for (const secret of ['Biscuit', 'Northwind', '555-0100', 'chicken', 'Kibble', 'thunder', '123456789', 'Contoso', 'Brand X', 'private', '2021-03-14', '2027-01-10']) expect(text).not.toContain(secret);
  });

  it('refuses a baby', () => {
    expect(() => petSummary({ ...PET, pet: undefined, kind: 'baby' }, [], [], [], [], [], NOW)).toThrow();
  });
});
