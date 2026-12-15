// Reports: totals for a day, a week or a month, a chart across the days, and each day's numbers.
import { BarChart3Icon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';
import { totalsOf, type Baby, type Entry, type Totals } from '../../shared/care';
import { addDays, daysIn, periodRange, startOfDay, type PeriodKind, type Range } from '../../shared/periods';
import { ColumnChart } from '@/components/charts';
import { Empty, PageTitle, Segmented, SectionTitle, TYPE_DOT } from '@/components/kit';
import { TotalTiles } from '@/components/totals';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { digits, useLang, useT, type Lang, type Messages } from '@/i18n';
import { useEntries } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { useNow } from '@/lib/hooks';
import { cn } from '@/lib/utils';

interface Day { start: number; list: Entry[]; totals: Totals }

const format = (ts: number, lang: Lang, o: Intl.DateTimeFormatOptions) => new Date(ts).toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, o);
const isDailyCare = (e: Entry) => e.data.type === 'feed' || e.data.type === 'pump' || e.data.type === 'sleep' || e.data.type === 'diaper';

export function Reports({ baby }: { baby: Baby }) {
  const t = useT();
  const lang = useLang();
  const R = t.hub.reports;
  const today = startOfDay(useNow(60_000));
  const [kind, setKind] = useState<PeriodKind>('day');
  /** A day inside the period on show; null follows today. */
  const [anchor, setAnchor] = useState<number | null>(null);
  const calendar = lang === 'fa' ? 'persian' : 'gregorian';
  const range = periodRange(kind, anchor ?? today, calendar);
  const current = today >= range.from && today < range.to;
  const { entries, error } = useEntries(baby.id, range);

  /** Goes to the period that holds `day`; the period with today in it keeps following today. */
  const show = (day: number) => setAnchor(periodRange(kind, day, calendar).to > today ? null : day);

  // The server also sends timers still running from before the range; they belong to their own day.
  const list = entries?.filter((e) => e.at >= range.from && e.at < range.to) ?? null;
  const days: Day[] = list ? daysIn(range).map((start) => {
    const end = addDays(start, 1);
    const own = list.filter((e) => e.at >= start && e.at < end);
    return { start, list: own, totals: totalsOf(own) };
  }) : [];

  // Averages use the days with daily care logged. Today isn't over, so it is left out once there is another day.
  const logged = days.filter((d) => d.start <= today && d.list.some(isDailyCare));
  const full = logged.filter((d) => d.start !== today);
  const averaged = full.length ? full : logged;
  const avgOf = totalsOf(averaged.flatMap((d) => d.list));
  const avgDays = kind === 'day' ? 0 : averaged.length;
  const totals = totalsOf(list ?? []);
  const name = periodName(kind, range, today, lang, R);
  const dates = periodDates(kind, range, lang);

  return (
    <div className="grid gap-5">
      <PageTitle title={R.title} sub={R.sub(baby.name)} />
      <Segmented label={R.title} value={kind} onChange={setKind} options={[{ value: 'day', label: R.day }, { value: 'week', label: R.week }, { value: 'month', label: R.month }]} />

      <div className="bg-card shadow-soft flex items-center gap-2 rounded-2xl border p-1.5">
        <Button size="icon" variant="ghost" aria-label={R.prev} onClick={() => show(addDays(range.from, -1))}><ChevronLeftIcon className="flip-rtl" /></Button>
        <div className="flex-1 text-center" aria-live="polite">
          <p className="font-bold">{name}</p>
          {kind !== 'month' && name !== dates && <p className="text-muted-foreground text-xs">{dates}</p>}
        </div>
        <Button size="icon" variant="ghost" aria-label={R.next} disabled={current} onClick={() => show(range.to)}><ChevronRightIcon className="flip-rtl" /></Button>
      </div>

      {error && !list ? <Alert variant="destructive"><AlertDescription>{errorText(error)}</AlertDescription></Alert>
        : !list ? <div className="bg-muted h-64 animate-pulse rounded-2xl" />
          : !list.length ? <Empty icon={<BarChart3Icon />} title={R.emptyTitle} body={R.emptyBody} />
            : (
              <>
                <section className="grid gap-2">
                  <TotalTiles totals={totals} avgOf={avgOf} days={avgDays} />
                  {avgDays > 0 && <p className="text-muted-foreground text-xs">{digits(R.averageNote(avgDays))}</p>}
                </section>
                {kind !== 'day' && <Trend kind={kind} days={days} />}
                <Details list={list} totals={totals} avgOf={avgOf} avgDays={avgDays} />
                {kind !== 'day' && <ByDay days={days.filter((d) => d.list.length).reverse()} onPick={(d) => { setKind('day'); setAnchor(d >= today ? null : d); }} />}
              </>
            )}
    </div>
  );
}

function periodName(kind: PeriodKind, r: Range, today: number, lang: Lang, R: Messages['hub']['reports']): string {
  const has = (day: number) => day >= r.from && day < r.to;
  if (kind === 'month') return format(r.from, lang, { month: 'long', year: 'numeric' });
  if (kind === 'week') return has(today) ? R.thisWeek : has(addDays(today, -7)) ? R.lastWeek : periodDates(kind, r, lang);
  if (has(today)) return R.today;
  return has(addDays(today, -1)) ? R.yesterday : format(r.from, lang, { weekday: 'long' });
}

function periodDates(kind: PeriodKind, r: Range, lang: Lang): string {
  const o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  return kind === 'day' ? format(r.from, lang, { ...o, year: 'numeric' }) : `${format(r.from, lang, o)} – ${format(addDays(r.to, -1), lang, o)}`;
}

type Metric = 'feeds' | 'bottle' | 'pump' | 'sleep' | 'diapers';

function Trend({ kind, days }: { kind: PeriodKind; days: Day[] }) {
  const t = useT();
  const lang = useLang();
  const [metric, setMetric] = useState<Metric>('feeds');
  const ml = (v: number) => t.hub.totals.ml(v);
  const M: Record<Metric, { label: string; title: string; color: string; value: (x: Totals) => number; tip: (x: Totals) => string }> = {
    feeds: { label: t.hub.today.feeds, title: t.hub.today.weekFeeds, color: 'fill-feed', value: (x) => x.feeds, tip: (x) => String(x.feeds) },
    bottle: { label: t.hub.log.bottle, title: t.hub.reports.bottleChart, color: 'fill-feed', value: (x) => x.bottleMl, tip: (x) => ml(x.bottleMl) },
    pump: { label: t.hub.reports.pumpShort, title: t.hub.reports.pumpChart, color: 'fill-pump', value: (x) => x.pumpMl, tip: (x) => ml(x.pumpMl) },
    sleep: { label: t.hub.today.sleep, title: t.hub.today.weekSleep, color: 'fill-sleep', value: (x) => Math.round(x.sleepMin / 6) / 10, tip: (x) => t.hub.dur(x.sleepMin) },
    diapers: { label: t.hub.today.diapers, title: t.hub.today.weekDiapers, color: 'fill-diaper', value: (x) => x.diapers, tip: (x) => String(x.diapers) },
  };
  const m = M[metric];
  const data = days.map((d) => ({
    key: String(d.start),
    label: format(d.start, lang, kind === 'week' ? { weekday: 'narrow' } : { day: 'numeric' }),
    value: m.value(d.totals),
    tip: `${format(d.start, lang, { weekday: 'short', day: 'numeric', month: 'short' })}: ${digits(m.tip(d.totals))}`,
  }));
  return (
    <section className="bg-card shadow-soft grid gap-4 rounded-2xl border p-4 sm:p-5">
      <Segmented label={t.hub.reports.chart} value={metric} onChange={setMetric} className="no-scrollbar overflow-x-auto" options={(Object.keys(M) as Metric[]).map((value) => ({ value, label: M[value].label }))} />
      <ColumnChart key={metric} data={data} color={m.color} title={m.title} format={(v) => digits(Math.round(v * 10) / 10)} />
      <p className="text-muted-foreground text-xs">{m.title}</p>
    </section>
  );
}

type CountKey = Exclude<keyof Totals, 'maxTemp' | 'longestSleepMin'>;
interface Row { label: string; value: string; avg?: string }

/** Every number, with its daily average for a week or a month. Rows with nothing are left out. */
function Details({ list, totals: s, avgOf, avgDays }: { list: Entry[]; totals: Totals; avgOf: Totals; avgDays: number }) {
  const t = useT();
  const R = t.hub.reports, L = t.hub.totals;
  const count = (v: number) => digits(Math.round(v * 10) / 10);
  const ml = (v: number) => digits(L.ml(Math.round(v)));
  const dur = (v: number) => digits(t.hub.dur(v));
  const row = (label: string, key: CountKey, text: (v: number) => string, average = true): Row | null =>
    (s[key] ? { label, value: text(s[key]), avg: average && avgDays ? text(avgOf[key] / avgDays) : undefined } : null);
  const only = (label: string, value: string | false): Row | null => (value ? { label, value } : null);

  const meds = new Map<string, number>();
  for (const e of list) if (e.data.type === 'med') meds.set(e.data.name, (meds.get(e.data.name) ?? 0) + 1);

  const groups: { dot: string; rows: (Row | null)[] }[] = [
    { dot: TYPE_DOT.feed, rows: [row(t.hub.today.feeds, 'feeds', count), row(R.breastFeeds, 'breastFeeds', count), row(R.breastTime, 'breastMin', dur), row(R.bottles, 'bottleFeeds', count), row(R.bottleMl, 'bottleMl', ml), row(R.formulaMl, 'formulaMl', ml), row(R.solids, 'solids', count)] },
    { dot: TYPE_DOT.pump, rows: [row(R.pumps, 'pumps', count), row(R.pumpMl, 'pumpMl', ml), only(R.perPump, s.pumps > 1 && ml(s.pumpMl / s.pumps))] },
    { dot: TYPE_DOT.sleep, rows: [row(R.sleepTime, 'sleepMin', dur), row(R.sleeps, 'sleeps', count), only(R.longestSleep, s.longestSleepMin > 0 && dur(s.longestSleepMin))] },
    { dot: TYPE_DOT.diaper, rows: [row(R.changes, 'diapers', count), row(t.hub.log.wet, 'wet', count), row(t.hub.log.dirty, 'dirty', count)] },
    { dot: TYPE_DOT.med, rows: [...[...meds].map(([name, k]) => only(name, digits(L.times(k)))), only(L.highestTemp, s.maxTemp !== null && digits(t.hub.log.describe.temp(s.maxTemp)))] },
    { dot: TYPE_DOT.note, rows: [row(L.measurements, 'growth', count, false), row(R.milestones, 'milestones', count, false), row(R.vaccines, 'vaccines', count, false), row(L.notes, 'notes', count, false)] },
  ];
  const rows = groups.flatMap((g) => g.rows.filter((r) => r !== null).map((r, i) => ({ ...r, dot: g.dot, first: i === 0 })));

  return (
    <section className="grid gap-3">
      <SectionTitle>{R.details}</SectionTitle>
      <div className="bg-card shadow-soft overflow-hidden rounded-2xl border">
        <table className="w-full text-sm">
          <thead className={cn(!avgDays && 'sr-only')}>
            <tr className="text-muted-foreground border-b text-xs">
              <th scope="col" className="px-4 py-2 text-start font-semibold">{R.what}</th>
              <th scope="col" className="px-2 py-2 text-end font-semibold">{R.total}</th>
              {avgDays > 0 && <th scope="col" className="px-4 py-2 text-end font-semibold">{R.average}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={cn(r.first && i > 0 && 'border-t')}>
                <th scope="row" className="px-4 py-2 text-start font-medium">
                  <span className="flex items-center gap-2"><span aria-hidden className={cn('size-2 shrink-0 rounded-full', r.first && r.dot)} /><bdi>{r.label}</bdi></span>
                </th>
                <td className={cn('tnum py-2 text-end font-bold ltr:whitespace-nowrap', avgDays ? 'px-2' : 'px-4')}>{r.value}</td>
                {avgDays > 0 && <td className="tnum text-muted-foreground px-4 py-2 text-end ltr:whitespace-nowrap">{r.avg ?? '–'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground text-xs">{R.countedNote}</p>
    </section>
  );
}

function ByDay({ days, onPick }: { days: Day[]; onPick: (start: number) => void }) {
  const t = useT();
  const lang = useLang();
  const L = t.hub.totals;
  return (
    <section className="grid gap-3">
      <SectionTitle>{t.hub.reports.byDay}</SectionTitle>
      <ol className="bg-card shadow-soft divide-y rounded-2xl border">
        {days.map(({ start, totals: s }) => {
          const parts = [
            s.feeds > 0 && { key: 'feed', dot: TYPE_DOT.feed, text: L.feedsN(s.feeds) },
            s.bottleMl > 0 && { key: 'bottle', dot: TYPE_DOT.feed, text: t.hub.today.bottle(s.bottleMl) },
            s.pumps > 0 && { key: 'pump', dot: TYPE_DOT.pump, text: L.pumpedN(s.pumpMl) },
            s.sleepMin > 0 && { key: 'sleep', dot: TYPE_DOT.sleep, text: L.slept(t.hub.dur(s.sleepMin)) },
            s.diapers > 0 && { key: 'diaper', dot: TYPE_DOT.diaper, text: L.diapersN(s.diapers) },
          ].filter((x) => !!x);
          return (
            <li key={start}>
              <button type="button" onClick={() => onPick(start)} className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start transition-colors">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{format(start, lang, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
                  <span className="text-muted-foreground flex flex-wrap gap-x-3 text-sm">
                    {parts.map((p) => <span key={p.key} className="flex items-center gap-1.5"><span aria-hidden className={cn('size-1.5 rounded-full', p.dot)} />{digits(p.text)}</span>)}
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className="flip-rtl text-muted-foreground size-4 shrink-0" />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
