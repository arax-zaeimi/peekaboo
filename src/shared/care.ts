// Baby records shared by the server and the browser: shapes, ages and growth maths.
import type { GroomTask, PetInfo, Severity, ShotKey, Sign, Stool } from './pets.js';
import { WHO, type Lms } from './who.js';

export type Sex = 'girl' | 'boy';
export const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const;
export type Province = (typeof PROVINCES)[number];

/** A family keeps records for babies and for pets. A pet has the same profile, plus `pet`. */
export type Kind = 'baby' | 'pet';

export interface BabyProfile {
  name: string;
  /** YYYY-MM-DD (a pet's can be a guess: see `birthApprox`). */
  birthDate: string;
  /** Used only for growth charts (the WHO standards differ for girls and boys). */
  sex: Sex | null;
  /** For the vaccine schedule. */
  province: Province | null;
  /** Missing means a baby, so records made before pets existed stay babies. */
  kind?: Kind;
  /** A pet whose birthday is a best guess (a rescue, for example). */
  birthApprox?: boolean;
  pet?: PetInfo;
}

/** Everything in this file is named for babies, but a "baby" record is any member of the family the log is kept for, pet or child. */
export interface Baby extends BabyProfile { id: string; createdAt: number }

export const isPet = (b: { kind?: Kind }): boolean => b.kind === 'pet';

export type FeedKind = 'breast' | 'bottle' | 'solids';
export type Side = 'left' | 'right' | 'both';

/** One record in the log. `at` is when it happened (or started); `end` is set for things with a duration. */
export type EntryData =
  | { type: 'feed'; kind: 'breast'; side: Side; note?: string }
  | { type: 'feed'; kind: 'bottle'; ml: number; milk: 'breast' | 'formula'; note?: string }
  | { type: 'feed'; kind: 'solids'; food?: string; note?: string }
  | { type: 'pump'; ml: number; note?: string }
  | { type: 'sleep'; note?: string }
  | { type: 'diaper'; wet: boolean; dirty: boolean; note?: string }
  | { type: 'growth'; weightKg?: number; lengthCm?: number; headCm?: number; note?: string }
  | { type: 'temp'; celsius: number; note?: string }
  | { type: 'med'; name: string; dose?: string; plan?: string; note?: string }
  | { type: 'milestone'; key: string; note?: string }
  | { type: 'vaccine'; key: string; note?: string }
  | { type: 'note'; text: string }
  // Pets. A dose or a grooming task done for a repeating plan carries that plan's id.
  | { type: 'meal'; kind: 'meal' | 'treat'; ate: 'all' | 'some' | 'none'; food?: string; grams?: number; note?: string }
  | { type: 'water'; amount: 'less' | 'normal' | 'more'; note?: string }
  | { type: 'potty'; pee: boolean; poop: boolean; stool?: Stool; note?: string }
  | { type: 'walk'; note?: string }
  | { type: 'symptom'; signs: Sign[]; severity: Severity; note?: string }
  | { type: 'weight'; kg: number; /** Body condition score, 1 to 9. */ bcs?: number; note?: string }
  | { type: 'shot'; key: ShotKey; /** When the next one is due, YYYY-MM-DD. */ dueAgain?: string; note?: string }
  | { type: 'vet'; reason: string; vet?: string; cost?: number; followUp?: string; note?: string }
  | { type: 'groom'; task: GroomTask; plan?: string; note?: string };

export type EntryType = EntryData['type'];
export const ENTRY_TYPES: readonly EntryType[] = [
  'feed', 'pump', 'sleep', 'diaper', 'growth', 'temp', 'med', 'milestone', 'vaccine', 'note',
  'meal', 'water', 'potty', 'walk', 'symptom', 'weight', 'shot', 'vet', 'groom',
];

export interface Entry {
  id: string;
  babyId: string;
  at: number;
  /** For sleep and breastfeeding: null while it is still going (a running timer). */
  end: number | null;
  data: EntryData;
  /** Name of the device that logged it. */
  by: string | null;
  updatedAt: number;
}

export interface Insight {
  /** What is happening around now, in 2–4 short points. */
  now: string[];
  /** What to expect in the next few weeks. */
  next: string[];
  /** Gentle observations from the last week's records (may be empty). */
  patterns: string[];
  /** When to call a doctor or Health Link 811. */
  watch: string[];
  createdAt: number;
  provider: string;
  lang?: 'en' | 'fa';
}

// ---------- ages ----------
const DAY = 86_400_000;

/** Sleep, breastfeeding and walks have a start and an end, and can run as a timer. Everything else happens at one moment. */
export function isTimed(d: EntryData): boolean {
  return d.type === 'sleep' || d.type === 'walk' || (d.type === 'feed' && d.kind === 'breast');
}

export function parseDate(d: string): Date {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, day ?? 1);
}

/** Age in days, months (calendar), and the remainder, at `now`. */
export function ageOf(birthDate: string, now = Date.now()): { days: number; weeks: number; months: number; monthDays: number; exactMonths: number } {
  const b = parseDate(birthDate);
  const n = new Date(now);
  const days = Math.max(0, Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() - b.getTime()) / DAY));
  let months = (n.getFullYear() - b.getFullYear()) * 12 + (n.getMonth() - b.getMonth());
  if (n.getDate() < b.getDate()) months--;
  months = Math.max(0, months);
  const anchor = new Date(b.getFullYear(), b.getMonth() + months, b.getDate());
  const monthDays = Math.max(0, Math.floor((n.getTime() - anchor.getTime()) / DAY));
  return { days, weeks: Math.floor(days / 7), months, monthDays, exactMonths: days / 30.4375 };
}

/** The date a baby reaches `months` months old (for due dates). */
export function dateAtMonths(birthDate: string, months: number): Date {
  const b = parseDate(birthDate);
  const whole = Math.floor(months);
  const d = new Date(b.getFullYear(), b.getMonth() + whole, b.getDate());
  return new Date(d.getTime() + Math.round((months - whole) * 30.4375) * DAY);
}

// ---------- growth (WHO LMS method) ----------
export type GrowthMeasure = 'weight' | 'length' | 'head';
export const GROWTH_MAX_MONTHS = 24;

function lmsAt(measure: GrowthMeasure, sex: Sex, months: number): Lms | null {
  if (months < 0 || months > GROWTH_MAX_MONTHS) return null;
  const table = WHO[measure][sex];
  const i = Math.min(Math.floor(months), GROWTH_MAX_MONTHS - 1);
  const f = months - i;
  const a = table[i]!, b = table[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** Standard normal cumulative distribution (Abramowitz–Stegun 7.1.26, error < 1.5e-7). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Percentile (0–100) of a measurement for a baby's sex and age, or null outside 0–24 months. */
export function percentile(measure: GrowthMeasure, sex: Sex, months: number, value: number): number | null {
  const lms = lmsAt(measure, sex, months);
  if (!lms || !(value > 0)) return null;
  const [l, m, s] = lms;
  const z = Math.abs(l) < 1e-6 ? Math.log(value / m) / s : (Math.pow(value / m, l) - 1) / (l * s);
  return Math.round(normalCdf(z) * 1000) / 10;
}

/** The measurement at a given z-score (for drawing percentile curves). */
export function valueAtZ(measure: GrowthMeasure, sex: Sex, months: number, z: number): number | null {
  const lms = lmsAt(measure, sex, months);
  if (!lms) return null;
  const [l, m, s] = lms;
  return Math.abs(l) < 1e-6 ? m * Math.exp(s * z) : m * Math.pow(1 + l * s * z, 1 / l);
}

/** z-scores of the curves drawn on growth charts: 3rd, 15th, 50th, 85th and 97th percentiles. */
export const CHART_CURVES = [
  { p: 3, z: -1.881 },
  { p: 15, z: -1.036 },
  { p: 50, z: 0 },
  { p: 85, z: 1.036 },
  { p: 97, z: 1.881 },
] as const;

// ---------- sleep and wake windows ----------
/**
 * Typical awake time between sleeps by age, in minutes (a common guide used by
 * paediatric sleep resources; every baby differs). Used for the gentle "next nap" hint.
 */
export function wakeWindow(months: number): { min: number; max: number } {
  if (months < 1) return { min: 35, max: 60 };
  if (months < 2) return { min: 60, max: 90 };
  if (months < 4) return { min: 75, max: 120 };
  if (months < 6) return { min: 105, max: 150 };
  if (months < 9) return { min: 120, max: 180 };
  if (months < 12) return { min: 150, max: 210 };
  if (months < 18) return { min: 180, max: 300 };
  return { min: 300, max: 360 };
}

/** Typical total sleep per 24 hours, in hours (Canadian Paediatric Society / AASM ranges). */
export function sleepNeed(months: number): { min: number; max: number } {
  if (months < 4) return { min: 14, max: 17 };
  if (months < 12) return { min: 12, max: 16 };
  if (months < 24) return { min: 11, max: 14 };
  return { min: 10, max: 13 };
}

// ---------- summaries ----------
/** Everything counted over some records: a day, a week, a month. */
export interface Totals {
  feeds: number;
  breastFeeds: number;
  breastMin: number;
  bottleFeeds: number;
  bottleMl: number;
  /** The part of `bottleMl` that was formula. */
  formulaMl: number;
  solids: number;
  pumps: number;
  pumpMl: number;
  sleeps: number;
  sleepMin: number;
  longestSleepMin: number;
  /** Changes: one that was both wet and dirty counts once. */
  diapers: number;
  wet: number;
  dirty: number;
  temps: number;
  maxTemp: number | null;
  meds: number;
  growth: number;
  milestones: number;
  vaccines: number;
  notes: number;
  // Pets
  meals: number;
  treats: number;
  /** Meals the pet did not eat at all. */
  mealsSkipped: number;
  walks: number;
  walkMin: number;
  pees: number;
  poops: number;
  drinks: number;
  symptoms: number;
  vetVisits: number;
  weighIns: number;
  shots: number;
  grooms: number;
}

/** Adds up records. A running timer counts as a feed or sleep, but adds no time until it is stopped. */
export function totalsOf(entries: Entry[]): Totals {
  const s: Totals = {
    feeds: 0, breastFeeds: 0, breastMin: 0, bottleFeeds: 0, bottleMl: 0, formulaMl: 0, solids: 0, pumps: 0, pumpMl: 0,
    sleeps: 0, sleepMin: 0, longestSleepMin: 0, diapers: 0, wet: 0, dirty: 0, temps: 0, maxTemp: null, meds: 0,
    growth: 0, milestones: 0, vaccines: 0, notes: 0,
    meals: 0, treats: 0, mealsSkipped: 0, walks: 0, walkMin: 0, pees: 0, poops: 0, drinks: 0, symptoms: 0, vetVisits: 0, weighIns: 0, shots: 0, grooms: 0,
  };
  for (const e of entries) {
    const d = e.data;
    const mins = e.end ? Math.max(0, Math.round((e.end - e.at) / 60_000)) : 0;
    switch (d.type) {
      case 'feed':
        s.feeds++;
        if (d.kind === 'breast') { s.breastFeeds++; s.breastMin += mins; }
        else if (d.kind === 'bottle') { s.bottleFeeds++; s.bottleMl += d.ml; if (d.milk === 'formula') s.formulaMl += d.ml; }
        else s.solids++;
        break;
      case 'pump': s.pumps++; s.pumpMl += d.ml; break;
      case 'sleep': s.sleeps++; s.sleepMin += mins; s.longestSleepMin = Math.max(s.longestSleepMin, mins); break;
      case 'diaper': s.diapers++; if (d.wet) s.wet++; if (d.dirty) s.dirty++; break;
      case 'temp': s.temps++; s.maxTemp = Math.max(s.maxTemp ?? d.celsius, d.celsius); break;
      case 'med': s.meds++; break;
      case 'growth': s.growth++; break;
      case 'milestone': s.milestones++; break;
      case 'vaccine': s.vaccines++; break;
      case 'note': s.notes++; break;
      case 'meal': if (d.kind === 'treat') s.treats++; else { s.meals++; if (d.ate === 'none') s.mealsSkipped++; } break;
      case 'water': s.drinks++; break;
      case 'potty': if (d.pee) s.pees++; if (d.poop) s.poops++; break;
      case 'walk': s.walks++; s.walkMin += mins; break;
      case 'symptom': s.symptoms++; break;
      case 'weight': s.weighIns++; break;
      case 'shot': s.shots++; break;
      case 'vet': s.vetVisits++; break;
      case 'groom': s.grooms++; break;
    }
  }
  return s;
}

export interface DaySummary extends Totals { day: string }

export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Per-day totals over the last `days` days (local time), oldest first. */
export function summarize(entries: Entry[], days: number, now = Date.now()): DaySummary[] {
  const byDay = new Map<string, Entry[]>();
  // Calendar days from noon, not steps of 24 hours, which would skip or repeat a day when the clocks change.
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  for (let i = 0; i < days; i++) { byDay.set(dayKey(d.getTime()), []); d.setDate(d.getDate() + 1); }
  for (const e of entries) byDay.get(dayKey(e.at))?.push(e);
  return [...byDay].map(([day, list]) => ({ day, ...totalsOf(list) }));
}
