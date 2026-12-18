// Reports for a pet: the last 7 or 30 days, with daily averages and a chart.
import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { summarize, totalsOf, type Baby } from '../../src/shared/care';
import { useEntries } from '../../src/client/lib/care-store';
import { petChart, petTiles, PET_METRICS, type PetMetric } from '../../src/client/lib/pet-view';
import { DAY, startOfDay } from '../../src/client/lib/today';
import { ColumnChart } from './charts';
import { useFormat, useLang, useT } from './i18n';
import { useNow } from './now';
import { tones } from './tones';
import { TotalGrid } from './total-grid';
import { Card, colors, Heading, Loading, Segmented } from './ui';

export function PetReports({ baby }: { baby: Baby }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const P = t.hub.pets, R = P.reports;
  const now = useNow(60_000);
  const today = startOfDay(now);
  const [days, setDays] = useState<7 | 30>(7);
  const [metric, setMetric] = useState<PetMetric>('meals');
  const { entries } = useEntries(baby.id, { from: today - (days - 1) * DAY, to: today + DAY });
  const list = useMemo(() => entries ?? [], [entries]);
  const daily = useMemo(() => summarize(list, days, now), [list, days, now]);
  const totals = totalsOf(list);
  const chart = petChart(daily, metric, t, lang, f.digits);
  const color = tones[chart.tone === 'feed' ? 'meal' : chart.tone === 'diaper' ? 'potty' : chart.tone === 'growth' ? 'walk' : 'water'];

  return (
    <>
      <Heading title={R.title} sub={baby.name} />
      <Segmented label={R.title} value={days} onChange={setDays} options={[{ value: 7, label: R.days7 }, { value: 30, label: R.days30 }]} />
      {entries === null ? <Loading /> : !list.length ? (
        <Card title={R.title}><Text style={styles.sub}>{R.empty}</Text></Card>
      ) : (
        <>
          <TotalGrid tiles={petTiles(totals, t, f.digits, { avgOf: totals, days })} />
          <Card title={chart.title}>
            <Segmented label={chart.title} value={metric} onChange={setMetric} options={PET_METRICS.map((m) => ({ value: m, label: P.chart.labels[m] ?? m }))} />
            <ColumnChart key={`${metric}${days}`} data={chart.data} color={color} title={chart.title} height={180} format={(v) => f.digits(metric === 'walks' ? t.hub.dur(v) : String(Math.round(v)))} />
          </Card>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
