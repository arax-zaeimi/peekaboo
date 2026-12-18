// The forms for a pet's records and repeating care, described once as data. The web and phone apps
// each draw the same fields, so a pet's record is made, checked and edited the same way everywhere.
import type { EntryData, EntryType } from '../../shared/care.js';
import {
  GROOM_TASKS, PLAN_KINDS, SHOTS_BY_SPECIES, SIGNS, STOOLS, UNITS, type GroomTask, type PlanData, type PlanKind, type ShotKey, type Sign, type Species, type Unit,
} from '../../shared/pets.js';
import type { Messages } from '../i18n/en.js';
import { num } from './entry-form.js';

export type FormValues = Record<string, string | boolean | string[]>;

export interface Option { value: string; label: string }

export type FieldDef =
  | { kind: 'choice'; id: string; label: string; options: Option[] }
  | { kind: 'multi'; id: string; label: string; options: Option[] }
  | { kind: 'number'; id: string; label: string; unit?: string; placeholder?: string; help?: string }
  | { kind: 'text'; id: string; label: string; placeholder?: string; help?: string; multiline?: boolean; max: number }
  | { kind: 'bool'; id: string; label: string }
  | { kind: 'date'; id: string; label: string; help?: string };

/** The record types a pet's log offers, in the order owners reach for them. */
export const PET_PICK_TYPES: EntryType[] = ['meal', 'walk', 'potty', 'water', 'symptom', 'weight', 'med', 'shot', 'vet', 'groom', 'temp', 'note'];

const opts = (keys: readonly string[], names: Record<string, string>): Option[] => keys.map((k) => ({ value: k, label: names[k] ?? k }));
const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));
const text = (v: FormValues, id: string): string => str(v[id]).trim();
const orUndef = (s: string): string | undefined => s || undefined;

/** The empty form for a record type. */
export function petDefaults(type: EntryType): FormValues {
  switch (type) {
    case 'meal': return { kind: 'meal', ate: 'all', food: '', grams: '', note: '' };
    case 'water': return { amount: 'normal', note: '' };
    case 'potty': return { pee: true, poop: false, stool: 'normal', note: '' };
    case 'symptom': return { signs: [], severity: 'mild', note: '' };
    case 'weight': return { kg: '', bcs: '', note: '' };
    case 'shot': return { key: 'rabies', dueAgain: '', note: '' };
    case 'vet': return { reason: '', vet: '', cost: '', followUp: '', note: '' };
    case 'groom': return { task: 'bath', note: '' };
    case 'med': return { name: '', dose: '', note: '' };
    case 'temp': return { celsius: '', note: '' };
    case 'note': return { text: '' };
    default: return { note: '' };
  }
}

/** The form for a record being edited. */
export function petFormFrom(type: EntryType, data: EntryData | undefined): FormValues {
  const base = petDefaults(type);
  if (!data) return base;
  const d = data as unknown as Record<string, unknown>;
  const out: FormValues = { ...base };
  for (const k of Object.keys(base)) {
    const v = d[k];
    if (v === undefined) continue;
    out[k] = Array.isArray(v) ? v.map(String) : typeof v === 'boolean' ? v : str(v);
  }
  if (type === 'med') out.name = str(d.name);
  return out;
}

/** What to ask for a record type, in the language of `t`. Some fields depend on what is already filled in. */
export function petFields(type: EntryType, v: FormValues, t: Messages, species: Species): FieldDef[] {
  const P = t.hub.pets, L = P.log;
  const noteField: FieldDef = { kind: 'text', id: 'note', label: t.hub.log.note, max: 300 };
  switch (type) {
    case 'meal': return [
      { kind: 'choice', id: 'kind', label: L.mealKind, options: [{ value: 'meal', label: L.meal }, { value: 'treat', label: L.treat }] },
      ...(v.kind === 'treat' ? [] : [{ kind: 'choice', id: 'ate', label: L.ate, options: opts(['all', 'some', 'none'], P.ate) } as FieldDef]),
      { kind: 'text', id: 'food', label: L.food, placeholder: L.foodPlaceholder, max: 80 },
      ...(v.kind === 'treat' ? [] : [{ kind: 'number', id: 'grams', label: L.grams, unit: 'g', placeholder: '120' } as FieldDef]),
      noteField,
    ];
    case 'water': return [{ kind: 'choice', id: 'amount', label: L.waterAmount, options: opts(['normal', 'more', 'less'], P.water) }, noteField];
    case 'potty': return [
      { kind: 'bool', id: 'pee', label: L.pee },
      { kind: 'bool', id: 'poop', label: L.poop },
      ...(v.poop ? [{ kind: 'choice', id: 'stool', label: L.stool, options: opts(STOOLS, P.stools) } as FieldDef] : []),
      noteField,
    ];
    case 'walk': return [noteField];
    case 'symptom': return [
      { kind: 'multi', id: 'signs', label: L.signs, options: opts(SIGNS, P.signs) },
      { kind: 'choice', id: 'severity', label: L.severity, options: opts(['mild', 'moderate', 'severe'], P.severity) },
      noteField,
    ];
    case 'weight': return [
      { kind: 'number', id: 'kg', label: L.kg, unit: 'kg', placeholder: species === 'cat' ? '4.2' : '12.4' },
      { kind: 'number', id: 'bcs', label: L.bcs, placeholder: '5', help: L.bcsHelp },
      noteField,
    ];
    case 'shot': return [
      { kind: 'choice', id: 'key', label: L.shotWhich, options: opts(SHOTS_BY_SPECIES[species], P.shots) },
      { kind: 'date', id: 'dueAgain', label: L.dueAgain, help: L.dueAgainHelp },
      noteField,
    ];
    case 'vet': return [
      { kind: 'text', id: 'reason', label: L.reason, placeholder: L.reasonPlaceholder, max: 120 },
      { kind: 'text', id: 'vet', label: L.vetName, max: 60 },
      { kind: 'number', id: 'cost', label: L.cost },
      { kind: 'date', id: 'followUp', label: L.followUp },
      noteField,
    ];
    case 'groom': return [{ kind: 'choice', id: 'task', label: L.task, options: opts(GROOM_TASKS, P.tasks) }, noteField];
    case 'med': return [
      { kind: 'text', id: 'name', label: t.hub.log.medName, placeholder: t.hub.log.medPlaceholder, max: 60 },
      { kind: 'text', id: 'dose', label: t.hub.log.dose, placeholder: t.hub.log.dosePlaceholder, max: 40 },
      noteField,
    ];
    case 'temp': return [{ kind: 'number', id: 'celsius', label: t.hub.log.celsius, unit: '°C', placeholder: '38.6', help: L.tempHelp }, noteField];
    case 'note': return [{ kind: 'text', id: 'text', label: t.hub.log.text, multiline: true, max: 1000 }];
    default: return [noteField];
  }
}

/** The record from the form; null when something needed is missing. `plan` links a dose or task to its repeating care. */
export function buildPetEntry(type: EntryType, v: FormValues, plan?: string): EntryData | null {
  const note = orUndef(text(v, 'note'));
  switch (type) {
    case 'meal': {
      const food = orUndef(text(v, 'food'));
      if (v.kind === 'treat') return { type, kind: 'treat', ate: 'all', food, note };
      const g = num(text(v, 'grams'));
      return { type, kind: 'meal', ate: str(v.ate) as 'all', food, grams: g && g > 0 ? Math.round(g) : undefined, note };
    }
    case 'water': return { type, amount: str(v.amount) as 'normal', note };
    case 'potty': return v.pee || v.poop ? { type, pee: !!v.pee, poop: !!v.poop, stool: v.poop ? (str(v.stool) as 'normal') : undefined, note } : null;
    case 'walk': return { type, note };
    case 'symptom': {
      const signs = (Array.isArray(v.signs) ? v.signs : []).filter((s): s is Sign => (SIGNS as readonly string[]).includes(s));
      return signs.length ? { type, signs, severity: str(v.severity) as 'mild', note } : null;
    }
    case 'weight': {
      const kg = num(text(v, 'kg'));
      if (!kg || kg <= 0) return null;
      const b = num(text(v, 'bcs'));
      return { type, kg: Math.round(kg * 100) / 100, bcs: b && b >= 1 && b <= 9 ? Math.round(b) : undefined, note };
    }
    case 'shot': return { type, key: str(v.key) as ShotKey, dueAgain: orUndef(text(v, 'dueAgain')), note };
    case 'vet': {
      const reason = text(v, 'reason');
      return reason ? { type, reason, vet: orUndef(text(v, 'vet')), cost: num(text(v, 'cost')), followUp: orUndef(text(v, 'followUp')), note } : null;
    }
    case 'groom': return { type, task: str(v.task) as GroomTask, plan, note };
    case 'med': return text(v, 'name') ? { type, name: text(v, 'name'), dose: orUndef(text(v, 'dose')), plan, note } : null;
    case 'temp': { const c = num(text(v, 'celsius')); return c ? { type, celsius: Math.round(c * 10) / 10, note } : null; }
    case 'note': return text(v, 'text') ? { type, text: text(v, 'text') } : null;
    default: return null;
  }
}

// ---------- repeating care ----------
/** Times of day offered for a medicine given every day. */
export const DOSE_TIMES = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'] as const;

export function planDefaults(kind: PlanKind, today: string): FormValues {
  return {
    kind, name: '', dose: '', task: 'bath',
    freq: kind === 'med' ? 'daily' : 'every',
    times: kind === 'med' ? ['08:00', '20:00'] : [],
    n: kind === 'task' ? '3' : '1',
    unit: kind === 'task' ? 'week' : 'month',
    start: today, end: '', note: '',
  };
}

export function planFormFrom(p: PlanData): FormValues {
  return {
    kind: p.kind, name: p.name, dose: p.dose ?? '', task: p.task ?? 'bath',
    freq: p.times?.length ? 'daily' : 'every',
    times: p.times ?? [], n: String(p.every.n), unit: p.every.unit, start: p.start, end: p.end ?? '', note: p.note ?? '',
  };
}

export function planFields(v: FormValues, t: Messages): FieldDef[] {
  const P = t.hub.pets, L = P.plans;
  const kind = str(v.kind) as PlanKind;
  const fields: FieldDef[] = [
    { kind: 'choice', id: 'kind', label: L.kind, options: PLAN_KINDS.map((k) => ({ value: k, label: L.kinds[k]! })) },
  ];
  if (kind === 'task') fields.push({ kind: 'choice', id: 'task', label: L.task, options: opts(GROOM_TASKS, P.tasks) });
  fields.push({ kind: 'text', id: 'name', label: kind === 'task' ? L.taskName : L.name, placeholder: L.namePlaceholders[kind], max: 60 });
  if (kind === 'med') fields.push({ kind: 'text', id: 'dose', label: t.hub.log.dose, placeholder: t.hub.log.dosePlaceholder, max: 40 });
  if (kind === 'med') fields.push({ kind: 'choice', id: 'freq', label: L.freq, options: [{ value: 'daily', label: L.daily }, { value: 'every', label: L.every }] });
  if (kind === 'med' && v.freq === 'daily') fields.push({ kind: 'multi', id: 'times', label: L.times, options: DOSE_TIMES.map((x) => ({ value: x, label: x })) });
  else {
    fields.push({ kind: 'number', id: 'n', label: L.everyN, placeholder: '1' });
    fields.push({ kind: 'choice', id: 'unit', label: L.unit, options: UNITS.map((u) => ({ value: u, label: L.units[u]! })) });
  }
  fields.push({ kind: 'date', id: 'start', label: L.start, help: L.startHelp });
  if (kind === 'med') fields.push({ kind: 'date', id: 'end', label: L.end, help: L.endHelp });
  fields.push({ kind: 'text', id: 'note', label: t.hub.log.note, max: 300 });
  return fields;
}

/** The plan from the form; null when something needed is missing. */
export function buildPlan(v: FormValues, t: Messages): PlanData | null {
  const kind = str(v.kind) as PlanKind;
  const task = kind === 'task' ? (str(v.task) as GroomTask) : undefined;
  const name = text(v, 'name') || (task && task !== 'other' ? t.hub.pets.tasks[task] ?? '' : '');
  if (!name || !text(v, 'start')) return null;
  const daily = kind === 'med' && v.freq === 'daily';
  const times = daily ? [...new Set(Array.isArray(v.times) ? v.times : [])].sort() : undefined;
  if (daily && !times?.length) return null;
  const n = daily ? 1 : Math.round(num(text(v, 'n')) ?? 0);
  if (!daily && (n < 1 || n > 60)) return null;
  const unit = (daily ? 'day' : str(v.unit)) as Unit;
  return {
    kind, name,
    dose: kind === 'med' ? orUndef(text(v, 'dose')) : undefined,
    every: { n, unit }, times,
    start: text(v, 'start'),
    end: kind === 'med' ? orUndef(text(v, 'end')) : undefined,
    task, note: orUndef(text(v, 'note')),
  };
}
