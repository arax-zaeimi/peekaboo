import { describe, expect, it } from 'vitest';
import type { Entry, EntryData } from '../src/shared/care';
import { en } from '../src/client/i18n/en';
import { describeEntry } from '../src/client/lib/describe';
import { buildEntry, EMPTY_FORM, formFrom } from '../src/client/lib/entry-form';
import { snapshot, startOfDay } from '../src/client/lib/today';

const entry = (at: number, end: number | null, data: EntryData): Entry => ({ id: `${at}`, babyId: 'b', at, end, data, by: null, updatedAt: at });
const same = (x: string | number) => String(x);

describe('the log form', () => {
  it('makes a record from what was typed', () => {
    expect(buildEntry('feed', { ...EMPTY_FORM, kind: 'bottle', ml: '120', milk: 'formula' })).toEqual({ type: 'feed', kind: 'bottle', ml: 120, milk: 'formula', note: undefined });
    expect(buildEntry('temp', { ...EMPTY_FORM, celsius: '37,24' })).toEqual({ type: 'temp', celsius: 37.2, note: undefined });
    expect(buildEntry('growth', { ...EMPTY_FORM, weight: '5,4' })).toMatchObject({ type: 'growth', weightKg: 5.4 });
    expect(buildEntry('note', { ...EMPTY_FORM, text: '  first smile ' })).toEqual({ type: 'note', text: 'first smile' });
  });

  it('refuses a record that is missing what it needs', () => {
    expect(buildEntry('feed', { ...EMPTY_FORM, kind: 'bottle', ml: '' })).toBeNull();
    expect(buildEntry('diaper', { ...EMPTY_FORM, wet: false, dirty: false })).toBeNull();
    expect(buildEntry('temp', { ...EMPTY_FORM, celsius: 'warm' })).toBeNull();
    expect(buildEntry('med', { ...EMPTY_FORM, medName: ' ' })).toBeNull();
    expect(buildEntry('note', { ...EMPTY_FORM, text: '' })).toBeNull();
  });

  it('fills the form from a saved record, and edits come back the same', () => {
    const data: EntryData = { type: 'feed', kind: 'bottle', ml: 90, milk: 'breast', note: 'sleepy' };
    expect(buildEntry('feed', formFrom(data))).toEqual(data);
    expect(buildEntry('diaper', formFrom({ wet: false, dirty: true }))).toEqual({ type: 'diaper', wet: false, dirty: true, note: undefined });
  });
});

describe('what Today shows', () => {
  const day = startOfDay(new Date(2026, 5, 10, 12).getTime());
  const at = (h: number, m = 0) => day + (h * 60 + m) * 60_000;

  it('finds the last feed and diaper, running timers and when the baby woke up', () => {
    const list = [
      entry(at(8), null, { type: 'feed', kind: 'bottle', ml: 100, milk: 'formula' }),
      entry(at(10), null, { type: 'feed', kind: 'bottle', ml: 120, milk: 'formula' }),
      entry(at(9), null, { type: 'diaper', wet: true, dirty: false }),
      entry(at(6), at(7, 30), { type: 'sleep' }),
      entry(at(-2), at(-1), { type: 'sleep' }),
    ];
    const s = snapshot(list, day);
    expect(s.lastFeed?.at).toBe(at(10));
    expect(s.lastDiaper?.at).toBe(at(9));
    expect(s.running).toEqual([]);
    expect(s.awakeSince).toBe(at(7, 30));
    expect(s.todays.map((e) => e.at)).toEqual([at(10), at(9), at(8), at(6)]);
  });

  it('shows a running sleep and no awake time', () => {
    const s = snapshot([entry(at(6), at(7), { type: 'sleep' }), entry(at(9), null, { type: 'sleep' })], day);
    expect(s.runningSleep?.at).toBe(at(9));
    expect(s.awakeSince).toBeNull();
  });
});

describe('one line for a record', () => {
  it('says what was logged', () => {
    expect(describeEntry(entry(1, null, { type: 'feed', kind: 'breast', side: 'left' }), en, same)).toBe(en.hub.log.describe.breast(en.hub.log.left));
    expect(describeEntry(entry(1, null, { type: 'note', text: 'hello' }), en, same)).toBe('hello');
  });
});
