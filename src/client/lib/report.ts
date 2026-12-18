// What the Reports page works out from a period's records: each day's totals, the averages, the
// numbers in the details table and the chart's metrics. Shared by the web and the phone app, which
// only draw it.
import { totalsOf, type DaySummary, type Entry, type EntryType, type Totals } from '../../shared/care.js';
import { addDays, daysIn, type PeriodKind, type Range } from '../../shared/periods.js';
import type { Lang } from '../i18n/format.js';
import type { Messages } from '../i18n/en.js';

export interface Day { start: number; list: Entry[]; totals: Totals }

const isDailyCare = (e: Entry) => e.data.type === 'feed' || e.data.type === 'pump' || e.data.type === 'sleep' || e.data.type === 'diaper';

export const dayLabel = (ts: number, lang: Lang, o: Intl.DateTimeFormatOptions) => new Date(ts).toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, o);

export interface Report {
  /** The records inside the range. The server also sends timers still running from before it; they belong to their own day. */
  list: Entry[];
  days: Day[];
  totals: Totals;
  avgOf: Totals;
  /** How many days the averages cover; 0 for a single day. */
  avgDays: number;
}

/** Averages use the days with daily care logged. Today isn't over, so it is left out once there is another day. */
export function report(entries: Entry[], range: Range, today: number, kind: PeriodKind): Report {
  const list = entries.filter((e) => e.at >= range.from && e.at < range.to);
  const days: Day[] = daysIn(range).map((start) => {
    const end = addDays(start, 1);
    const own = list.filter((e) => e.at >= start && e.at < end);
    return { start, list: own, totals: totalsOf(own) };
  });
  const logged = days.filter((d) => d.start <= today && d.list.some(isDailyCare));
  const full = logged.filter((d) => d.start !== today);
  const averaged = full.length ? full : logged;
  return {
    list, days,
    totals: totalsOf(list),
    avgOf: totalsOf(averaged.flatMap((d) => d.list)),
    avgDays: kind === 'day' ? 0 : averaged.length,
  };
}

export function periodDates(kind: PeriodKind, r: Range, lang: Lang): string {
  const o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  return kind === 'day' ? dayLabel(r.from, lang, { ...o, year: 'numeric' }) : `${dayLabel(r.from, lang, o)} – ${dayLabel(addDays(r.to, -1), lang, o)}`;
}

export function periodName(kind: PeriodKind, r: Range, today: number, lang: Lang, R: Messages['hub']['reports']): string {
  const has = (day: number) => day >= r.from && day < r.to;
  if (kind === 'month') return dayLabel(r.from, lang, { month: 'long', year: 'numeric' });
  if (kind === 'week') return has(today) ? R.thisWeek : has(addDays(today, -7)) ? R.lastWeek : periodDates(kind, r, lang);
  if (has(today)) return R.today;
  return has(addDays(today, -1)) ? R.yesterday : dayLabel(r.from, lang, { weekday: 'long' });
}

// ---------- the chart across days ----------
export type Metric = 'feeds' | 'bottle' | 'pump' | 'sleep' | 'diapers';
export const METRICS: Metric[] = ['feeds', 'bottle', 'pump', 'sleep', 'diapers'];

export interface MetricInfo { label: string; title: string; tone: 'feed' | 'pump' | 'sleep' | 'diaper'; value: (x: Totals) => number; tip: (x: Totals) => string }

export function metricInfo(t: Messages): Record<Metric, MetricInfo> {
  const ml = (v: number) => t.hub.totals.ml(v);
  return {
    feeds: { label: t.hub.today.feeds, title: t.hub.today.weekFeeds, tone: 'feed', value: (x) => x.feeds, tip: (x) => String(x.feeds) },
    bottle: { label: t.hub.log.bottle, title: t.hub.reports.bottleChart, tone: 'feed', value: (x) => x.bottleMl, tip: (x) => ml(x.bottleMl) },
    pump: { label: t.hub.reports.pumpShort, title: t.hub.reports.pumpChart, tone: 'pump', value: (x) => x.pumpMl, tip: (x) => ml(x.pumpMl) },
    sleep: { label: t.hub.today.sleep, title: t.hub.today.weekSleep, tone: 'sleep', value: (x) => Math.round(x.sleepMin / 6) / 10, tip: (x) => t.hub.dur(x.sleepMin) },
    diapers: { label: t.hub.today.diapers, title: t.hub.today.weekDiapers, tone: 'diaper', value: (x) => x.diapers, tip: (x) => String(x.diapers) },
  };
}

/** One column per day for the chart. */
export function trendColumns(kind: PeriodKind, days: Day[], m: MetricInfo, lang: Lang, digits: (s: string | number) => string) {
  return days.map((d) => ({
    key: String(d.start),
    label: dayLabel(d.start, lang, kind === 'week' ? { weekday: 'narrow' } : { day: 'numeric' }),
    value: m.value(d.totals),
    tip: `${dayLabel(d.start, lang, { weekday: 'short', day: 'numeric', month: 'short' })}: ${digits(m.tip(d.totals))}`,
  }));
}

// ---------- the details table ----------
type CountKey = Exclude<keyof Totals, 'maxTemp' | 'longestSleepMin'>;
export interface DetailRow { label: string; value: string; avg?: string; tone: EntryType; first: boolean }

/** Every number, with its daily average for a week or a month. Rows with nothing are left out. */
export function detailRows(list: Entry[], s: Totals, avgOf: Totals, avgDays: number, t: Messages, digits: (s: string | number) => string): DetailRow[] {
  type Row = { label: string; value: string; avg?: string };
  const R = t.hub.reports, L = t.hub.totals;
  const count = (v: number) => digits(Math.round(v * 10) / 10);
  const ml = (v: number) => digits(L.ml(Math.round(v)));
  const dur = (v: number) => digits(t.hub.dur(v));
  const row = (label: string, key: CountKey, text: (v: number) => string, average = true): Row | null =>
    (s[key] ? { label, value: text(s[key]), avg: average && avgDays ? text(avgOf[key] / avgDays) : undefined } : null);
  const only = (label: string, value: string | false): Row | null => (value ? { label, value } : null);

  const meds = new Map<string, number>();
  for (const e of list) if (e.data.type === 'med') meds.set(e.data.name, (meds.get(e.data.name) ?? 0) + 1);

  const groups: { tone: EntryType; rows: (Row | null)[] }[] = [
    { tone: 'feed', rows: [row(t.hub.today.feeds, 'feeds', count), row(R.breastFeeds, 'breastFeeds', count), row(R.breastTime, 'breastMin', dur), row(R.bottles, 'bottleFeeds', count), row(R.bottleMl, 'bottleMl', ml), row(R.formulaMl, 'formulaMl', ml), row(R.solids, 'solids', count)] },
    { tone: 'pump', rows: [row(R.pumps, 'pumps', count), row(R.pumpMl, 'pumpMl', ml), only(R.perPump, s.pumps > 1 && ml(s.pumpMl / s.pumps))] },
    { tone: 'sleep', rows: [row(R.sleepTime, 'sleepMin', dur), row(R.sleeps, 'sleeps', count), only(R.longestSleep, s.longestSleepMin > 0 && dur(s.longestSleepMin))] },
    { tone: 'diaper', rows: [row(R.changes, 'diapers', count), row(t.hub.log.wet, 'wet', count), row(t.hub.log.dirty, 'dirty', count)] },
    { tone: 'med', rows: [...[...meds].map(([name, k]) => only(name, digits(L.times(k)))), only(L.highestTemp, s.maxTemp !== null && digits(t.hub.log.describe.temp(s.maxTemp)))] },
    { tone: 'note', rows: [row(L.measurements, 'growth', count, false), row(R.milestones, 'milestones', count, false), row(R.vaccines, 'vaccines', count, false), row(L.notes, 'notes', count, false)] },
  ];
  return groups.flatMap((g) => g.rows.filter((r) => r !== null).map((r, i) => ({ ...r, tone: g.tone, first: i === 0 })));
}

/** The short lines under a day in the "by day" list. */
export function dayParts(s: Totals, t: Messages): { key: string; tone: EntryType; text: string }[] {
  const L = t.hub.totals;
  return [
    s.feeds > 0 && { key: 'feed', tone: 'feed' as const, text: L.feedsN(s.feeds) },
    s.bottleMl > 0 && { key: 'bottle', tone: 'feed' as const, text: t.hub.today.bottle(s.bottleMl) },
    s.pumps > 0 && { key: 'pump', tone: 'pump' as const, text: L.pumpedN(s.pumpMl) },
    s.sleepMin > 0 && { key: 'sleep', tone: 'sleep' as const, text: L.slept(t.hub.dur(s.sleepMin)) },
    s.diapers > 0 && { key: 'diaper', tone: 'diaper' as const, text: L.diapersN(s.diapers) },
  ].filter((x) => !!x);
}

// ---------- the last seven days on Today ----------
export type WeekMetric = 'sleep' | 'feeds' | 'pump' | 'diapers';
export const WEEK_METRICS: WeekMetric[] = ['sleep', 'feeds', 'pump', 'diapers'];

/** One column per day, with the chart's colour and title. */
export function weekChart(week: DaySummary[], metric: WeekMetric, t: Messages, lang: Lang, digits: (s: string | number) => string): { data: { key: string; label: string; value: number; tip: string }[]; tone: 'feed' | 'pump' | 'sleep' | 'diaper'; title: string } {
  const at = (day: string, o: Intl.DateTimeFormatOptions) => new Date(day + 'T12:00').toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, o);
  const data = week.map((d) => {
    const v = metric === 'sleep' ? Math.round(d.sleepMin / 6) / 10 : metric === 'feeds' ? d.feeds : metric === 'pump' ? d.pumpMl : d.diapers;
    const shown = metric === 'sleep' ? t.hub.dur(d.sleepMin) : metric === 'pump' ? t.hub.totals.ml(v) : digits(v);
    return { key: d.day, label: at(d.day, { weekday: 'narrow' }), value: v, tip: `${at(d.day, { weekday: 'long', day: 'numeric', month: 'short' })}: ${digits(shown)}` };
  });
  const tone = metric === 'sleep' ? 'sleep' : metric === 'feeds' ? 'feed' : metric === 'pump' ? 'pump' : 'diaper';
  const title = metric === 'sleep' ? t.hub.today.weekSleep : metric === 'feeds' ? t.hub.today.weekFeeds : metric === 'pump' ? t.hub.reports.pumpChart : t.hub.today.weekDiapers;
  return { data, tone, title };
}
