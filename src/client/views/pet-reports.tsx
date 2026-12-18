// Reports for a pet: the last 7 or 30 days, with daily averages and a chart.
import { BarChart3Icon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { summarize, totalsOf, type Baby } from '../../shared/care';
import { ColumnChart } from '@/components/charts';
import { Empty, PageTitle, Segmented, SectionTitle, Stat } from '@/components/kit';
import { digits, useLang, useT } from '@/i18n';
import { useEntries } from '@/lib/care-store';
import { useNow } from '@/lib/hooks';
import { petChart, petTiles, PET_METRICS, type PetMetric } from '@/lib/pet-view';
import { DAY, startOfDay } from '@/lib/today';

export function PetReports({ baby }: { baby: Baby }) {
  const t = useT();
  const lang = useLang();
  const P = t.hub.pets, R = P.reports;
  const now = useNow(60_000);
  const today = startOfDay(now);
  const [days, setDays] = useState<7 | 30>(7);
  const [metric, setMetric] = useState<PetMetric>('meals');
  const { entries } = useEntries(baby.id, { from: today - (days - 1) * DAY, to: today + DAY });
  const list = entries ?? [];
  const daily = useMemo(() => summarize(list, days, now), [list, days, now]);
  const totals = totalsOf(list);
  const chart = petChart(daily, metric, t, lang, digits);
  const color = { feed: 'fill-feed', growth: 'fill-growth', diaper: 'fill-diaper', pump: 'fill-pump' }[chart.tone];

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageTitle title={R.title} sub={baby.name} />
      <Segmented label={R.title} value={days} onChange={setDays} options={[{ value: 7, label: R.days7 }, { value: 30, label: R.days30 }]} />
      {entries === null ? <div className="bg-muted h-64 animate-pulse rounded-2xl" />
        : !list.length ? <Empty icon={<BarChart3Icon />} title={R.title} body={R.empty} />
          : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {petTiles(totals, t, (x) => digits(x), { avgOf: totals, days }).map((x) => <Stat key={x.key} tone={x.key} label={x.label} value={x.value} sub={x.sub} />)}
              </div>
              <section className="bg-card shadow-soft grid grid-cols-1 gap-4 rounded-2xl border p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <SectionTitle>{chart.title}</SectionTitle>
                  <Segmented label={chart.title} value={metric} onChange={setMetric} options={PET_METRICS.map((m) => ({ value: m, label: P.chart.labels[m] ?? m }))} />
                </div>
                <ColumnChart key={`${metric}${days}`} data={chart.data} color={color} title={chart.title} height={180}
                  format={(v) => digits(metric === 'walks' ? t.hub.dur(v) : String(Math.round(v)))} />
              </section>
            </>
          )}
    </div>
  );
}
