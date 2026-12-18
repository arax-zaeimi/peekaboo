// What the pet screens show, worked out from the records: today's snapshot, the totals tiles, the
// week chart, the wording of the early warnings and of repeating care, and the sitter card.
// Shared by the web and phone apps, which only draw it.
import { ageOf, isTimed, type Baby, type DaySummary, type Entry, type EntryData, type EntryType, type Totals } from '../../shared/care.js';
import type { Due, Flag, Plan, PlanData, ShotStatus, Species } from '../../shared/pets.js';
import type { Messages } from '../i18n/en.js';
import { shortDate, timeOfDay, type Lang } from '../i18n/format.js';

type Digits = (s: string | number) => string;

// ---------- today ----------
export interface PetSnapshot {
  /** Timers still going (a walk). */
  running: Entry[];
  runningWalk: Entry | undefined;
  lastMeal: Entry | undefined;
  lastPotty: Entry | undefined;
  lastWalk: Entry | undefined;
  /** Records from `today` on, newest first. */
  todays: Entry[];
}

export function petSnapshot(list: Entry[], today: number): PetSnapshot {
  const running = list.filter((e) => e.end === null && isTimed(e.data));
  const lastOf = (pred: (e: Entry) => boolean) => list.filter(pred).sort((a, b) => b.at - a.at)[0];
  return {
    running,
    runningWalk: running.find((e) => e.data.type === 'walk'),
    lastMeal: lastOf((e) => e.data.type === 'meal' && e.data.kind === 'meal'),
    lastPotty: lastOf((e) => e.data.type === 'potty'),
    lastWalk: lastOf((e) => e.data.type === 'walk' && e.end !== null),
    todays: list.filter((e) => e.at >= today).sort((a, b) => b.at - a.at),
  };
}

/** "3 years, 2 mo", or weeks and days for a very young pet. */
export function petAge(birthDate: string, t: Messages, now = Date.now()): string {
  const a = ageOf(birthDate, now);
  if (a.months > 0) return t.age(a.months);
  return a.weeks ? t.hub.pets.age.weeks(a.weeks) : t.hub.pets.age.days(a.days);
}

// ---------- totals ----------
export interface PetTileText { key: EntryType; label: string; value: string; sub?: string }

/** The tiles for a pet's day, week or month. For a week or month pass `days` and `avgOf` to show daily averages. */
export function petTiles(s: Totals, t: Messages, digits: Digits, opts: { avgOf?: Totals; days?: number } = {}): PetTileText[] {
  const { avgOf, days } = opts;
  const P = t.hub.pets.tiles;
  const one = (x: number) => digits(Math.round(x * 10) / 10);
  const avg = (pick: (x: Totals) => number, text: (v: number) => string) => (avgOf && days ? t.hub.totals.aDay(text(pick(avgOf) / days)) : undefined);
  const dur = (m: number) => digits(t.hub.dur(m));
  const tiles: (PetTileText & { n: number; always?: boolean })[] = [
    {
      key: 'meal', label: P.meals, value: digits(s.meals), n: s.meals, always: true,
      sub: days ? avg((x) => x.meals, one) : digits([s.mealsSkipped ? P.notEaten(s.mealsSkipped) : '', s.treats ? P.treats(s.treats) : ''].filter(Boolean).join(' · ')) || undefined,
    },
    { key: 'walk', label: P.walks, value: dur(s.walkMin), n: s.walks, always: true, sub: days ? avg((x) => x.walkMin, dur) : s.walks ? digits(P.walkCount(s.walks)) : undefined },
    { key: 'potty', label: P.bathroom, value: digits(s.pees + s.poops), n: s.pees + s.poops, always: true, sub: days ? avg((x) => x.pees + x.poops, one) : digits(P.peePoop(s.pees, s.poops)) },
    { key: 'water', label: P.water, value: digits(s.drinks), n: s.drinks },
    { key: 'med', label: P.medicine, value: digits(s.meds), n: s.meds, sub: digits(t.hub.totals.doses(s.meds)) },
    { key: 'symptom', label: P.symptoms, value: digits(s.symptoms), n: s.symptoms },
    { key: 'groom', label: P.grooming, value: digits(s.grooms), n: s.grooms },
    { key: 'vet', label: P.vet, value: digits(s.vetVisits), n: s.vetVisits },
  ];
  return tiles.filter((x) => x.always || x.n > 0).map(({ key, label, value, sub }) => ({ key, label, value, sub }));
}

// ---------- the chart across days ----------
export const PET_METRICS = ['meals', 'walks', 'bathroom', 'water'] as const;
export type PetMetric = (typeof PET_METRICS)[number];

export function petChart(days: DaySummary[], metric: PetMetric, t: Messages, lang: Lang, digits: Digits): { data: { key: string; label: string; value: number; tip: string }[]; tone: 'feed' | 'growth' | 'diaper' | 'pump'; title: string } {
  const at = (day: string, o: Intl.DateTimeFormatOptions) => new Date(day + 'T12:00').toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, o);
  const long = days.length > 8;
  const data = days.map((d) => {
    const v = metric === 'meals' ? d.meals : metric === 'walks' ? d.walkMin : metric === 'bathroom' ? d.pees + d.poops : d.drinks;
    const shown = metric === 'walks' ? t.hub.dur(v) : String(v);
    return {
      key: d.day,
      label: at(d.day, long ? { day: 'numeric' } : { weekday: 'narrow' }),
      value: v,
      tip: `${at(d.day, { weekday: 'long', day: 'numeric', month: 'short' })}: ${digits(shown)}`,
    };
  });
  const P = t.hub.pets.chart;
  return { data, tone: metric === 'meals' ? 'feed' : metric === 'walks' ? 'growth' : metric === 'bathroom' ? 'diaper' : 'pump', title: P.titles[metric]! };
}

// ---------- early warnings ----------
/** One plain sentence for a warning. It says what was seen and who to tell, never what is wrong. */
export function flagText(f: Flag, t: Messages, species: Species, digits: Digits): string {
  const F = t.hub.pets.flags;
  switch (f.id) {
    case 'urgent-sign': return f.sign === 'straining' && species === 'cat' ? F.strainingCat : F.urgent[f.sign ?? 'other'] ?? F.severe;
    case 'severe': return F.severe;
    case 'temp-extreme': return F.tempExtreme;
    case 'fever': return F.fever;
    case 'vomiting-many': return digits(F.vomitingMany(f.n ?? 3));
    case 'vomiting-days': return digits(F.vomitingDays(f.n ?? 2));
    case 'diarrhea': return digits(F.diarrhea(f.n ?? 2));
    case 'blood-stool': return F.bloodStool;
    case 'not-eating': return species === 'cat' ? F.notEatingCat : F.notEating;
    case 'drinking-more': return digits(F.drinkingMore(f.n ?? 3));
    case 'low-energy': return digits(F.lowEnergy(f.n ?? 2));
    case 'weight-loss': return digits(F.weightLoss(Math.abs(f.pct ?? 0)));
    case 'weight-gain': return digits(F.weightGain(Math.abs(f.pct ?? 0)));
  }
}

// ---------- repeating care ----------
/** The record that marks a plan as done now: a dose given, or a task finished. */
export function doneEntryFor(plan: Plan): EntryData {
  const p = plan.data;
  return p.kind === 'task' ? { type: 'groom', task: p.task ?? 'other', plan: plan.id } : { type: 'med', name: p.name, dose: p.dose, plan: plan.id };
}

/** "Every day at 08:00, 20:00", "Every 2 weeks · until 30 Jun". */
export function planLine(p: PlanData, t: Messages, lang: Lang, digits: Digits): string {
  const L = t.hub.pets.plans;
  const how = p.times?.length ? L.dailyAt(p.times.join(', ')) : L.everyUnit(p.every.n, p.every.unit);
  const until = p.end ? ` · ${L.until(shortDate(new Date(p.end + 'T12:00'), lang))}` : '';
  return digits(`${how}${until}`);
}

/** When something is due: a time of day for a dose, a date for the rest. */
export function dueText(d: Due, t: Messages, lang: Lang, digits: Digits, now = Date.now()): string {
  const L = t.hub.pets.plans;
  if (d.status === 'done') return digits(L.doneAt(timeOfDay(new Date(d.doneAt ?? d.at), lang)));
  if (d.plan.data.times?.length && d.slot !== undefined) return digits(timeOfDay(new Date(d.at), lang));
  const days = Math.round((d.at - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return L.today;
  if (days === 1) return L.tomorrow;
  if (days < 0) return digits(L.daysLate(-days));
  return digits(shortDate(new Date(d.at), lang));
}

// ---------- the sitter and emergency card ----------
export interface CardInput {
  pet: Baby;
  /** The latest weigh-in, in kg. */
  weightKg?: number;
  plans: Plan[];
  shots: ShotStatus[];
  /** Include the owner's permission for the sitter to take the pet to a vet. */
  permission: boolean;
  now?: number;
}

export interface Card { title: string; sections: { title: string; lines: string[] }[]; text: string }

/** One page a sitter, a boarding kennel or an emergency vet can read. The owner chooses who gets it. */
export function sitterCard(c: CardInput, t: Messages, lang: Lang, digits: Digits): Card {
  const P = t.hub.pets, C = P.card;
  const pet = c.pet, info = pet.pet;
  const now = c.now ?? Date.now();
  const sections: Card['sections'] = [];
  const add = (title: string, lines: (string | false | undefined)[]) => {
    const kept = lines.filter((x): x is string => !!x);
    if (kept.length) sections.push({ title, lines: kept });
  };

  const sex = pet.sex === 'girl' ? P.form.female : pet.sex === 'boy' ? P.form.male : '';
  const about = [
    P.species[info?.species ?? 'other'], info?.breed, petAge(pet.birthDate, t, now) + (pet.birthApprox ? ` (${C.approx})` : ''),
    [sex, info?.fixed ? P.form.fixed.toLowerCase() : ''].filter(Boolean).join(', '),
    c.weightKg ? `${digits(c.weightKg)} kg` : '',
  ].filter(Boolean).join(' · ');
  add(C.about, [digits(about), info?.microchip && `${P.form.microchip}: ${info.microchip}`]);

  add(C.food, [info?.routine]);

  const active = c.plans.filter((p) => !p.data.end || new Date(p.data.end + 'T23:59:59').getTime() >= now);
  add(C.care, active.map((p) => `${p.data.name}${p.data.dose ? ` ${p.data.dose}` : ''}: ${planLine(p.data, t, lang, digits)}`));

  add(C.health, [
    info?.health,
    ...c.shots.filter((s) => s.last).map((s) => `${P.shots[s.key]}: ${s.dueAgain ? C.dueOn(shortDate(new Date(s.dueAgain + 'T12:00'), lang)) : C.given(shortDate(new Date(s.last!.at), lang))}`),
  ]);

  add(C.vets, [
    info?.vet && [info.vet.name, info.vet.phone].filter(Boolean).join(': '),
    info?.emergencyVet && `${C.emergency} ${[info.emergencyVet.name, info.emergencyVet.phone].filter(Boolean).join(': ')}`,
    C.poison,
  ]);

  add(C.sitter, [info?.sitter, c.permission && C.permission(pet.name)]);

  const title = C.title(pet.name);
  const text = [title, ...sections.map((s) => `\n${s.title.toUpperCase()}\n${s.lines.join('\n')}`)].join('\n');
  return { title, sections, text };
}
