// Pets: what a pet's profile and records hold, repeating care (medicine, flea and tick, grooming),
// vaccine status, weight trends and the early-warning rules. Pure, and shared by the server, the web
// app and the phone app. These rules help an owner notice a change and tell the vet; they never diagnose.
import { dayKey, parseDate, type Entry } from './care.js';

// ---------- the pet ----------
export const SPECIES = ['dog', 'cat', 'other'] as const;
export type Species = (typeof SPECIES)[number];

export interface Contact { name: string; phone?: string }

/** What is kept about a pet besides the name, birthday and sex a baby has too. */
export interface PetInfo {
  species: Species;
  breed?: string;
  /** Spayed or neutered. */
  fixed?: boolean;
  microchip?: string;
  vet?: Contact;
  emergencyVet?: Contact;
  /** Allergies and health conditions, in the owner's words. */
  health?: string;
  /** Food, amounts and the daily routine. */
  routine?: string;
  /** What a sitter should know, and when to call the vet. */
  sitter?: string;
}

// ---------- records ----------
export const STOOLS = ['normal', 'soft', 'watery', 'hard', 'bloody'] as const;
export type Stool = (typeof STOOLS)[number];

export const SIGNS = [
  'vomiting', 'diarrhea', 'not-eating', 'low-energy', 'hiding', 'limping', 'scratching', 'coughing', 'sneezing', 'drinking-more',
  'straining', 'breathing', 'swollen-belly', 'ate-toxin', 'seizure', 'other',
] as const;
export type Sign = (typeof SIGNS)[number];

/** Signs that mean a vet right away, however mild the owner thinks the pet looks. */
export const URGENT_SIGNS: readonly Sign[] = ['straining', 'breathing', 'swollen-belly', 'ate-toxin', 'seizure'];

export const SEVERITIES = ['mild', 'moderate', 'severe'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SHOT_KEYS = ['rabies', 'dhpp', 'bordetella', 'lepto', 'lyme', 'flu', 'fvrcp', 'felv', 'other'] as const;
export type ShotKey = (typeof SHOT_KEYS)[number];

/** The shots offered for each kind of pet, in the order owners know them. */
export const SHOTS_BY_SPECIES: Record<Species, readonly ShotKey[]> = {
  dog: ['rabies', 'dhpp', 'bordetella', 'lepto', 'lyme', 'flu', 'other'],
  cat: ['rabies', 'fvrcp', 'felv', 'other'],
  other: ['rabies', 'other'],
};

/** The shots every dog or cat is expected to have (the rest depend on where they live and go). */
export const CORE_SHOTS: Record<Species, readonly ShotKey[]> = { dog: ['rabies', 'dhpp'], cat: ['rabies', 'fvrcp'], other: [] };

export const GROOM_TASKS = ['bath', 'brush', 'nails', 'teeth', 'ears', 'other'] as const;
export type GroomTask = (typeof GROOM_TASKS)[number];

/** Record types only pets have. Babies have the others, and both can keep temperature, medicine and notes. */
export const PET_ENTRY_TYPES = ['meal', 'water', 'potty', 'walk', 'symptom', 'weight', 'shot', 'vet', 'groom'] as const;
export const BABY_ONLY_TYPES = ['feed', 'pump', 'sleep', 'diaper', 'growth', 'milestone', 'vaccine'] as const;

// ---------- repeating care ----------
export const PLAN_KINDS = ['med', 'prevent', 'task'] as const;
/** med: medicine with doses. prevent: flea and tick, heartworm, worming. task: grooming and the like. */
export type PlanKind = (typeof PLAN_KINDS)[number];

export const UNITS = ['day', 'week', 'month', 'year'] as const;
export type Unit = (typeof UNITS)[number];
export interface Every { n: number; unit: Unit }

export interface PlanData {
  kind: PlanKind;
  name: string;
  dose?: string;
  every: Every;
  /** Times of day ("08:00") for a medicine given every day. */
  times?: string[];
  /** The first day it is due, YYYY-MM-DD. */
  start: string;
  /** The last day (a course of medicine), YYYY-MM-DD. */
  end?: string;
  task?: GroomTask;
  note?: string;
}

export interface Plan { id: string; babyId: string; data: PlanData; createdAt: number }

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const startOfDay = (ts: number): number => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const endDay = (s: string): number => parseDate(s).getTime();

/** A time plus some days, weeks, months or years, by the calendar (the 31st plus a month is the end of that month). */
export function addEvery(ts: number, e: Every): number {
  const d = new Date(ts);
  if (e.unit === 'day') d.setDate(d.getDate() + e.n);
  else if (e.unit === 'week') d.setDate(d.getDate() + 7 * e.n);
  else {
    const day = d.getDate();
    d.setDate(1);
    if (e.unit === 'month') d.setMonth(d.getMonth() + e.n); else d.setFullYear(d.getFullYear() + e.n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return d.getTime();
}

/** True for a medicine given at set times every day. */
export const hasSlots = (p: PlanData): boolean => !!p.times?.length && p.every.n === 1 && p.every.unit === 'day';

/** Records that mark a plan as done: a dose given, or a grooming task finished. */
export function doneEntries(plan: Plan, entries: Entry[]): Entry[] {
  return entries.filter((e) => (e.data.type === 'med' || e.data.type === 'groom') && e.data.plan === plan.id).sort((a, b) => b.at - a.at);
}

export type DueStatus = 'done' | 'due' | 'overdue' | 'upcoming';
export interface Due { plan: Plan; /** When it is due (a time for doses, the start of the day for the rest). */ at: number; status: DueStatus; slot?: number; doneAt?: number }

const ORDER: Record<DueStatus, number> = { overdue: 0, due: 1, upcoming: 2, done: 3 };

/** Everything that is due today or soon (within a week), and what was done today, most pressing first. */
export function dueNow(plans: Plan[], entries: Entry[], now: number): Due[] {
  const today = startOfDay(now);
  const out: Due[] = [];
  for (const plan of plans) {
    const p = plan.data;
    if (p.end && endDay(p.end) < today) continue;
    const start = endDay(p.start);
    const done = doneEntries(plan, entries);
    if (start > today + 7 * DAY) continue;
    if (hasSlots(p)) {
      if (start > today) { out.push({ plan, at: start, status: 'upcoming' }); continue; }
      const doneToday = done.filter((e) => e.at >= today && e.at < today + DAY).sort((a, b) => a.at - b.at);
      [...p.times!].sort().forEach((hm, i) => {
        const [h, m] = hm.split(':').map(Number);
        const at = today + (h! * 60 + m!) * 60_000;
        const d = doneToday[i];
        out.push({ plan, at, slot: i, ...(d ? { status: 'done' as const, doneAt: d.at } : { status: now >= at + 2 * HOUR ? 'overdue' as const : now >= at ? 'due' as const : 'upcoming' as const }) });
      });
      continue;
    }
    const last = done[0];
    if (last && last.at >= today) { out.push({ plan, at: last.at, status: 'done', doneAt: last.at }); continue; }
    const next = last ? startOfDay(addEvery(last.at, p.every)) : start;
    if (p.end && next > endDay(p.end)) continue;
    if (next < today) out.push({ plan, at: next, status: 'overdue' });
    else if (next === today) out.push({ plan, at: next, status: 'due' });
    else if (next <= today + 7 * DAY) out.push({ plan, at: next, status: 'upcoming' });
  }
  return out.sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.at - b.at);
}

/** When a plan was last done and when it is next due (null when it has ended). */
export function planNext(plan: Plan, entries: Entry[], now: number): { last: number | null; next: number | null } {
  const p = plan.data, today = startOfDay(now);
  const last = doneEntries(plan, entries)[0]?.at ?? null;
  let next: number;
  if (hasSlots(p)) {
    const slots = [...p.times!].sort().map((hm) => { const [h, m] = hm.split(':').map(Number); return today + (h! * 60 + m!) * 60_000; });
    // The next time of day that has not come yet: today's, or the first one tomorrow.
    next = Math.max(slots.find((t) => t > now) ?? addEvery(slots[0]!, { n: 1, unit: 'day' }), endDay(p.start));
  } else next = last ? startOfDay(addEvery(last, p.every)) : endDay(p.start);
  if (p.end && next > endDay(p.end) + DAY - 1) return { last, next: null };
  return { last, next };
}

/** A plan that has run its course (its last day has passed). */
export const planEnded = (p: PlanData, now: number): boolean => !!p.end && endDay(p.end) < startOfDay(now);

// ---------- vaccines ----------
export type ShotState = 'none' | 'ok' | 'soon' | 'overdue';
export interface ShotStatus { key: ShotKey; last?: Entry; dueAgain?: string; state: ShotState }

const STATE_ORDER: Record<ShotState, number> = { overdue: 0, soon: 1, none: 2, ok: 3 };

/** Where each shot stands: when it was last given and whether the next one is due. `shots` are the pet's shot records. */
export function shotStatuses(species: Species, shots: Entry[], now: number): ShotStatus[] {
  const today = startOfDay(now);
  const given = shots.filter((e) => e.data.type === 'shot').sort((a, b) => b.at - a.at);
  const keys = new Set<ShotKey>([...SHOTS_BY_SPECIES[species], ...given.map((e) => (e.data.type === 'shot' ? e.data.key : 'other'))]);
  const list: ShotStatus[] = [];
  for (const key of keys) {
    const last = given.find((e) => e.data.type === 'shot' && e.data.key === key);
    if (!last || last.data.type !== 'shot') {
      if (key !== 'other') list.push({ key, state: 'none' });
      continue;
    }
    const dueAgain = last.data.dueAgain;
    const state: ShotState = !dueAgain ? 'ok' : endDay(dueAgain) < today ? 'overdue' : endDay(dueAgain) <= today + 30 * DAY ? 'soon' : 'ok';
    list.push({ key, last, dueAgain, state });
  }
  const core = new Set<ShotKey>(CORE_SHOTS[species]);
  // A shot that was never recorded only matters for the core ones; the rest are listed in the picker.
  return list.filter((s) => s.state !== 'none' || core.has(s.key)).sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]);
}

// ---------- weight ----------
export interface WeightPoint { id: string; at: number; kg: number; bcs?: number }

/** Weigh-ins, oldest first. */
export function weightPoints(entries: Entry[]): WeightPoint[] {
  return entries
    .flatMap((e) => (e.data.type === 'weight' ? [{ id: e.id, at: e.at, kg: e.data.kg, bcs: e.data.bcs }] : []))
    .sort((a, b) => a.at - b.at);
}

/** The change in weight, in percent, from about `days` before the latest weigh-in; null when there is nothing to compare with. */
export function weightChange(points: WeightPoint[], days: number): number | null {
  const latest = points[points.length - 1];
  if (!latest || points.length < 2) return null;
  const target = latest.at - days * DAY;
  let best: WeightPoint | undefined;
  for (const p of points.slice(0, -1)) if (!best || Math.abs(p.at - target) < Math.abs(best.at - target)) best = p;
  if (!best || Math.abs(best.at - target) > days * DAY * 0.4) return null;
  return Math.round(((latest.kg - best.kg) / best.kg) * 1000) / 10;
}

// ---------- early warnings ----------
export type FlagId =
  | 'urgent-sign' | 'severe' | 'temp-extreme' | 'fever' | 'vomiting-many' | 'vomiting-days' | 'diarrhea' | 'blood-stool'
  | 'not-eating' | 'drinking-more' | 'low-energy' | 'weight-loss' | 'weight-gain';

export interface Flag {
  id: FlagId;
  /** urgent: call a vet now. watch: tell the vet soon. */
  level: 'urgent' | 'watch';
  /** How many times or days it happened. */
  n?: number;
  /** A change in weight, in percent. */
  pct?: number;
  sign?: Sign;
}

const FEVER = 39.5, HEAT = 40.5, COLD = 37.2;

/**
 * What in the last days is worth a call to the vet. `recent` is at least the last 5 days of records;
 * `weights` all weigh-ins. Rules are deliberately cautious and plain: a pattern is shown, never a diagnosis.
 */
export function petWatch(birthDate: string, recent: Entry[], weights: WeightPoint[], now: number): Flag[] {
  const flags: Flag[] = [];
  const ago = (ms: number) => (e: Entry) => now - e.at <= ms && e.at <= now + 5 * 60_000;
  const symptoms = recent.flatMap((e) => (e.data.type === 'symptom' ? [{ e, d: e.data }] : []));
  const signsIn = (ms: number, ...s: Sign[]) => symptoms.filter((x) => ago(ms)(x.e) && x.d.signs.some((g) => s.includes(g)));
  const daysWith = (ms: number, hit: (e: Entry) => boolean) => new Set(recent.filter((e) => ago(ms)(e) && hit(e)).map((e) => dayKey(e.at))).size;

  const urgentSeen = new Set<Sign>();
  for (const x of signsIn(DAY, ...URGENT_SIGNS)) for (const g of x.d.signs) if (URGENT_SIGNS.includes(g) && !urgentSeen.has(g)) { urgentSeen.add(g); flags.push({ id: 'urgent-sign', level: 'urgent', sign: g }); }
  if (!urgentSeen.size && symptoms.some((x) => ago(DAY)(x.e) && x.d.severity === 'severe')) flags.push({ id: 'severe', level: 'urgent' });

  const temps = recent.flatMap((e) => (e.data.type === 'temp' && ago(DAY)(e) ? [e.data.celsius] : []));
  if (temps.length && (Math.max(...temps) >= HEAT || Math.min(...temps) <= COLD)) flags.push({ id: 'temp-extreme', level: 'urgent' });
  else if (temps.length && Math.max(...temps) >= FEVER) flags.push({ id: 'fever', level: 'watch' });

  const vomits = signsIn(DAY, 'vomiting').length;
  const vomitDays = daysWith(4 * DAY, (e) => e.data.type === 'symptom' && e.data.signs.includes('vomiting'));
  if (vomits >= 3) flags.push({ id: 'vomiting-many', level: 'urgent', n: vomits });
  else if (vomitDays >= 2) flags.push({ id: 'vomiting-days', level: 'watch', n: vomitDays });

  const looseDays = daysWith(3 * DAY, (e) => (e.data.type === 'symptom' && e.data.signs.includes('diarrhea')) || (e.data.type === 'potty' && e.data.stool === 'watery'));
  if (looseDays >= 2) flags.push({ id: 'diarrhea', level: 'watch', n: looseDays });
  if (recent.some((e) => e.data.type === 'potty' && e.data.stool === 'bloody' && ago(2 * DAY)(e))) flags.push({ id: 'blood-stool', level: 'watch' });

  const meals = recent.filter((e) => e.data.type === 'meal' && e.data.kind === 'meal' && ago(36 * HOUR)(e)).sort((a, b) => b.at - a.at);
  const skipped = meals.length >= 2 && meals.slice(0, 2).every((e) => e.data.type === 'meal' && e.data.ate === 'none');
  if (skipped || signsIn(DAY, 'not-eating').length) flags.push({ id: 'not-eating', level: 'watch' });

  const thirsty = daysWith(5 * DAY, (e) => (e.data.type === 'water' && e.data.amount === 'more') || (e.data.type === 'symptom' && e.data.signs.includes('drinking-more')));
  if (thirsty >= 3) flags.push({ id: 'drinking-more', level: 'watch', n: thirsty });

  const tired = daysWith(3 * DAY, (e) => e.data.type === 'symptom' && (e.data.signs.includes('low-energy') || e.data.signs.includes('hiding')));
  if (tired >= 2) flags.push({ id: 'low-energy', level: 'watch', n: tired });

  // A growing pet gains weight; only an adult's change is worth a note.
  const adult = now - parseDate(birthDate).getTime() > 365 * DAY;
  if (adult) {
    const c30 = weightChange(weights, 30), c90 = weightChange(weights, 90);
    if (c30 !== null && c30 <= -5) flags.push({ id: 'weight-loss', level: 'watch', pct: c30 });
    else if (c90 !== null && c90 <= -10) flags.push({ id: 'weight-loss', level: 'watch', pct: c90 });
    else if (c90 !== null && c90 >= 10) flags.push({ id: 'weight-gain', level: 'watch', pct: c90 });
  }
  return flags.sort((a, b) => (a.level === b.level ? 0 : a.level === 'urgent' ? -1 : 1));
}

/** True for a record type only pets have. */
export const isPetType = (type: string): boolean => (PET_ENTRY_TYPES as readonly string[]).includes(type);
export const isBabyOnlyType = (type: string): boolean => (BABY_ONLY_TYPES as readonly string[]).includes(type);
