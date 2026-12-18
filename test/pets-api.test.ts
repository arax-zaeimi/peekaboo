import { describe, expect, it } from 'vitest';
import { newParent, srv, useServer } from './helpers.js';

useServer();

const DOG = {
  name: 'Biscuit', birthDate: '2022-04-10', sex: 'boy', province: null, kind: 'pet', birthApprox: true,
  pet: { species: 'dog', breed: 'Beagle', fixed: true, vet: { name: 'Contoso Vet', phone: '555-0100' }, health: 'Allergic to chicken' },
} as const;

async function setup() {
  const { parent } = await newParent();
  const baby = (await parent.req('GET', '/api/babies')).data.babies[0].id as string;
  const pet = (await parent.req('POST', '/api/babies', { profile: DOG })).data.id as string;
  return { parent, baby, pet };
}

describe('pets', () => {
  it('keeps a pet next to a baby, encrypted at rest, and refuses a half-made profile', async () => {
    const { parent, pet } = await setup();
    const list = (await parent.req('GET', '/api/babies')).data.babies;
    expect(list).toHaveLength(2);
    expect(list.find((b: { id: string }) => b.id === pet)).toMatchObject({ kind: 'pet', pet: { species: 'dog', breed: 'Beagle' } });
    // An old baby record has no kind at all, and stays a baby.
    expect(list[0].kind).toBeUndefined();
    const raw = srv.store.db.prepare('SELECT data FROM babies WHERE id = ?').get(pet) as { data: string };
    expect(raw.data).not.toContain('Biscuit');
    expect(raw.data).not.toContain('chicken');

    expect((await parent.req('POST', '/api/babies', { profile: { ...DOG, pet: undefined } })).status).toBe(400);
    expect((await parent.req('POST', '/api/babies', { profile: { ...DOG, kind: 'baby' } })).status).toBe(400);
    expect((await parent.req('POST', '/api/babies', { profile: { ...DOG, pet: { species: 'dog', vet: { name: '<b>x</b>', phone: '555-0100' } } } })).status).toBe(400);
    expect((await parent.req('POST', '/api/babies', { profile: { ...DOG, pet: { species: 'dog', vet: { name: 'Vet', phone: 'call me' } } } })).status).toBe(400);
    // A vet may be listed without a phone number, but not without a name.
    expect((await parent.req('POST', '/api/babies', { profile: { ...DOG, pet: { species: 'dog', vet: { name: 'Contoso Vet' } } } })).status).toBe(200);
    expect((await parent.req('POST', '/api/babies', { profile: { ...DOG, pet: { species: 'dog', vet: { phone: '555-0100' } } } })).status).toBe(400);
    // A baby cannot be turned into a pet by editing.
    const ava = (await parent.req('GET', '/api/babies')).data.babies[0];
    expect((await parent.req('POST', '/api/babies/update', { id: ava.id, profile: { ...DOG } })).status).toBe(400);
    expect((await parent.req('POST', '/api/babies/update', { id: pet, profile: { ...DOG, name: 'Biscuit II' } })).status).toBe(200);
  });

  it('keeps pet records for pets and baby records for babies', async () => {
    const { parent, baby, pet } = await setup();
    const at = Date.now() - 600_000;
    const add = (babyId: string, data: object, end: number | null = at) => parent.req('POST', '/api/entries', { babyId, at, end, data });
    expect((await add(pet, { type: 'meal', kind: 'meal', ate: 'some', food: 'Kibble', grams: 120 })).status).toBe(200);
    expect((await add(pet, { type: 'potty', pee: true, poop: false })).status).toBe(200);
    expect((await add(pet, { type: 'potty', pee: false, poop: false })).status).toBe(400);
    expect((await add(pet, { type: 'symptom', signs: ['vomiting', 'vomiting'], severity: 'mild' })).status).toBe(400);
    expect((await add(pet, { type: 'symptom', signs: ['vomiting'], severity: 'mild', note: 'after dinner' })).status).toBe(200);
    expect((await add(pet, { type: 'weight', kg: 12.4, bcs: 5 })).status).toBe(200);
    expect((await add(pet, { type: 'weight', kg: 500 })).status).toBe(400);
    expect((await add(pet, { type: 'shot', key: 'rabies', dueAgain: '2027-06-01' })).status).toBe(200);
    expect((await add(pet, { type: 'vet', reason: 'Yearly check', cost: 85.5 })).status).toBe(200);
    expect((await add(pet, { type: 'temp', celsius: 38.7 })).status).toBe(200);
    // Baby records do not fit a pet, and pet records do not fit a baby.
    expect((await add(pet, { type: 'diaper', wet: true, dirty: false })).status).toBe(400);
    expect((await add(pet, { type: 'feed', kind: 'solids' })).status).toBe(400);
    expect((await add(baby, { type: 'meal', kind: 'meal', ate: 'all' })).status).toBe(400);
    expect((await add(baby, { type: 'walk' }, null)).status).toBe(400);
    expect((await add(baby, { type: 'temp', celsius: 37.2 })).status).toBe(200);
    const raw = srv.store.db.prepare("SELECT data FROM entries WHERE type = 'symptom'").get() as { data: string };
    expect(raw.data).not.toContain('after dinner');
  });

  it('runs one walk timer at a time, and shows it until it is stopped', async () => {
    const { parent, pet } = await setup();
    const start = await parent.req('POST', '/api/entries', { babyId: pet, at: Date.now() - 3 * 24 * 3600_000, end: null, data: { type: 'walk' } });
    expect(start.status).toBe(200);
    expect(start.data.entry.end).toBeNull();
    expect((await parent.req('POST', '/api/entries', { babyId: pet, at: Date.now() - 1000, end: null, data: { type: 'walk' } })).status).toBe(409);
    // A running walk is listed even when it began before the window asked for.
    const today = await parent.req('GET', `/api/entries?baby=${pet}&from=${Date.now() - 3600_000}&to=${Date.now() + 1000}`);
    expect(today.data.entries.map((e: { id: string }) => e.id)).toContain(start.data.entry.id);
    const stop = await parent.req('POST', '/api/entries/update', { id: start.data.entry.id, at: start.data.entry.at, end: start.data.entry.at + 25 * 60_000, data: { type: 'walk' } });
    expect(stop.data.entry.end).toBe(start.data.entry.at + 25 * 60_000);
  });
});

describe('repeating care', () => {
  const MED = { kind: 'med', name: 'Apoquel', dose: '1 tablet', every: { n: 1, unit: 'day' }, times: ['08:00', '20:00'], start: '2026-06-01', end: '2026-06-30' } as const;

  it('saves, changes and removes a plan, sealed at rest', async () => {
    const { parent, pet } = await setup();
    const made = await parent.req('POST', '/api/plans', { babyId: pet, data: MED });
    expect(made.status).toBe(200);
    const id = made.data.plan.id as string;
    expect((await parent.req('GET', `/api/plans?baby=${pet}`)).data.plans).toHaveLength(1);
    const raw = srv.store.db.prepare('SELECT data FROM plans WHERE id = ?').get(id) as { data: string };
    expect(raw.data).not.toContain('Apoquel');

    const upd = await parent.req('POST', '/api/plans/update', { id, data: { ...MED, dose: '2 tablets' } });
    expect(upd.data.plan.data.dose).toBe('2 tablets');
    expect((await parent.req('POST', '/api/plans/delete', { id })).status).toBe(200);
    expect((await parent.req('POST', '/api/plans/delete', { id })).status).toBe(404);
  });

  it('refuses plans that make no sense', async () => {
    const { parent, pet } = await setup();
    const bad = (data: object) => parent.req('POST', '/api/plans', { babyId: pet, data });
    expect((await bad({ ...MED, every: { n: 2, unit: 'week' } })).status).toBe(400); // times need a daily plan
    expect((await bad({ ...MED, end: '2026-05-01' })).status).toBe(400);
    expect((await bad({ ...MED, times: ['8am'] })).status).toBe(400);
    expect((await bad({ ...MED, times: ['08:00', '08:00'] })).status).toBe(400);
    expect((await bad({ ...MED, task: 'bath' })).status).toBe(400);
    expect((await bad({ ...MED, kind: 'bake' })).status).toBe(400);
    expect((await parent.req('POST', '/api/plans', { babyId: 'x'.repeat(22), data: MED })).status).toBe(404);
  });

  it('marks a dose done on its own plan only', async () => {
    const { parent, pet } = await setup();
    const other = (await parent.req('POST', '/api/babies', { profile: { ...DOG, name: 'Mittens', pet: { species: 'cat' } } })).data.id as string;
    const plan = (await parent.req('POST', '/api/plans', { babyId: pet, data: MED })).data.plan.id as string;
    const at = Date.now() - 1000;
    const dose = (babyId: string, id: string) => parent.req('POST', '/api/entries', { babyId, at, end: at, data: { type: 'med', name: 'Apoquel', plan: id } });
    expect((await dose(pet, plan)).status).toBe(200);
    expect((await dose(other, plan)).status).toBe(400);
    expect((await dose(pet, 'z'.repeat(22))).status).toBe(400);
  });

  it('is part of the export, and goes with the pet when it is deleted', async () => {
    const { parent, pet } = await setup();
    await parent.req('POST', '/api/plans', { babyId: pet, data: MED });
    const out = (await parent.req('GET', '/api/export')).data;
    expect(out.babies.find((b: { id: string }) => b.id === pet).plans).toHaveLength(1);
    await parent.req('POST', '/api/babies/delete', { id: pet });
    expect((srv.store.db.prepare('SELECT COUNT(*) AS n FROM plans WHERE baby_id = ?').get(pet) as { n: number }).n).toBe(0);
  });
});
