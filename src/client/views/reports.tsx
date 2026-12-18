// Reports: totals for a day, a week or a month, a chart across the days, and each day's numbers.
import { BarChart3Icon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';
import type { Baby } from '../../shared/care';
import { addDays, periodRange, startOfDay, type PeriodKind } from '../../shared/periods';
import { ColumnChart } from '@/components/charts';
import { Empty, PageTitle, Segmented, SectionTitle, TYPE_DOT } from '@/components/kit';
import { TotalTiles } from '@/components/totals';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { digits, useLang, useT } from '@/i18n';
import { useEntries } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { useNow } from '@/lib/hooks';
import { dayLabel, dayParts, detailRows, METRICS, metricInfo, periodDates, periodName, report, trendColumns, type Day, type Metric, type Report } from '@/lib/report';
import { cn } from '@/lib/utils';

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

  const rep = entries ? report(entries, range, today, kind) : null;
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

      {error && !rep ? <Alert variant="destructive"><AlertDescription>{errorText(error)}</AlertDescription></Alert>
        : !rep ? <div className="bg-muted h-64 animate-pulse rounded-2xl" />
          : !rep.list.length ? <Empty icon={<BarChart3Icon />} title={R.emptyTitle} body={R.emptyBody} />
            : (
              <>
                <section className="grid gap-2">
                  <TotalTiles totals={rep.totals} avgOf={rep.avgOf} days={rep.avgDays} />
                  {rep.avgDays > 0 && <p className="text-muted-foreground text-xs">{digits(R.averageNote(rep.avgDays))}</p>}
                </section>
                {kind !== 'day' && <Trend kind={kind} days={rep.days} />}
                <Details rep={rep} />
                {kind !== 'day' && <ByDay days={rep.days.filter((d) => d.list.length).reverse()} onPick={(d) => { setKind('day'); setAnchor(d >= today ? null : d); }} />}
              </>
            )}
    </div>
  );
}

const FILL = { feed: 'fill-feed', pump: 'fill-pump', sleep: 'fill-sleep', diaper: 'fill-diaper' } as const;

function Trend({ kind, days }: { kind: PeriodKind; days: Day[] }) {
  const t = useT();
  const lang = useLang();
  const [metric, setMetric] = useState<Metric>('feeds');
  const M = metricInfo(t);
  const m = M[metric];
  const data = trendColumns(kind, days, m, lang, digits);
  return (
    <section className="bg-card shadow-soft grid gap-4 rounded-2xl border p-4 sm:p-5">
      <Segmented label={t.hub.reports.chart} value={metric} onChange={setMetric} className="no-scrollbar overflow-x-auto" options={METRICS.map((value) => ({ value, label: M[value].label }))} />
      <ColumnChart key={metric} data={data} color={FILL[m.tone]} title={m.title} format={(v) => digits(Math.round(v * 10) / 10)} />
      <p className="text-muted-foreground text-xs">{m.title}</p>
    </section>
  );
}

/** Every number, with its daily average for a week or a month. Rows with nothing are left out. */
function Details({ rep }: { rep: Report }) {
  const t = useT();
  const R = t.hub.reports;
  const { avgDays } = rep;
  const rows = detailRows(rep.list, rep.totals, rep.avgOf, avgDays, t, digits);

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
                  <span className="flex items-center gap-2"><span aria-hidden className={cn('size-2 shrink-0 rounded-full', r.first && TYPE_DOT[r.tone])} /><bdi>{r.label}</bdi></span>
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
  return (
    <section className="grid gap-3">
      <SectionTitle>{t.hub.reports.byDay}</SectionTitle>
      <ol className="bg-card shadow-soft divide-y rounded-2xl border">
        {days.map(({ start, totals: s }) => {
          const parts = dayParts(s, t);
          return (
            <li key={start}>
              <button type="button" onClick={() => onPick(start)} className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start transition-colors">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{dayLabel(start, lang, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
                  <span className="text-muted-foreground flex flex-wrap gap-x-3 text-sm">
                    {parts.map((p) => <span key={p.key} className="flex items-center gap-1.5"><span aria-hidden className={cn('size-1.5 rounded-full', TYPE_DOT[p.tone])} />{digits(p.text)}</span>)}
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
