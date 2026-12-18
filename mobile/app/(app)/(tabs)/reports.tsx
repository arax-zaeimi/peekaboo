import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isPet, type Baby } from '../../../../src/shared/care';
import { addDays, periodRange, startOfDay, type PeriodKind } from '../../../../src/shared/periods';
import { useEntries } from '../../../../src/client/lib/care-store';
import { dayLabel, dayParts, detailRows, METRICS, metricInfo, periodDates, periodName, report, trendColumns, type Day, type Metric, type Report } from '../../../../src/client/lib/report';
import { totalTiles } from '../../../../src/client/lib/total-tiles';
import { ColumnChart } from '../../../src/charts';
import { ForBaby } from '../../../src/for-baby';
import { PetReports } from '../../../src/pet-reports';
import { errorText, useFormat, useLang, useT } from '../../../src/i18n';
import { useNow } from '../../../src/now';
import { TotalGrid } from '../../../src/total-grid';
import { tones } from '../../../src/tones';
import { Card, colors, ErrorText, Heading, Loading, Segmented } from '../../../src/ui';

/** Reports: totals for a day, a week or a month, a chart across the days, and each day's numbers. */
export default function Reports() {
  return <ForBaby>{(baby) => (isPet(baby) ? <PetReports baby={baby} /> : <ReportsFor baby={baby} />)}</ForBaby>;
}

function ReportsFor({ baby }: { baby: Baby }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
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
    <>
      <Heading title={R.title} sub={R.sub(baby.name)} />
      <Segmented label={R.title} value={kind} onChange={setKind} options={[{ value: 'day', label: R.day }, { value: 'week', label: R.week }, { value: 'month', label: R.month }]} />
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={R.prev} onPress={() => show(addDays(range.from, -1))} style={styles.arrow}><Text style={styles.arrowText}>{t.dir === 'rtl' ? '›' : '‹'}</Text></Pressable>
        <View style={styles.name}>
          <Text style={styles.nameText}>{name}</Text>
          {kind !== 'month' && name !== dates ? <Text style={styles.sub}>{f.digits(dates)}</Text> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={R.next} disabled={current} onPress={() => show(range.to)} style={[styles.arrow, current && styles.off]}><Text style={styles.arrowText}>{t.dir === 'rtl' ? '‹' : '›'}</Text></Pressable>
      </View>

      {error && !rep ? <ErrorText text={errorText(error, t)} />
        : !rep ? <Loading />
          : !rep.list.length ? (
            <Card title={R.emptyTitle}><Text style={styles.body}>{R.emptyBody}</Text></Card>
          ) : (
            <>
              <TotalGrid tiles={totalTiles(rep.totals, t, f.digits, { avgOf: rep.avgOf, days: rep.avgDays })} />
              {rep.avgDays > 0 ? <Text style={styles.sub}>{f.digits(R.averageNote(rep.avgDays))}</Text> : null}
              {kind !== 'day' ? <Trend kind={kind} days={rep.days} /> : null}
              <Details rep={rep} />
              {kind !== 'day' ? <ByDay days={rep.days.filter((d) => d.list.length).reverse()} onPick={(d) => { setKind('day'); setAnchor(d >= today ? null : d); }} /> : null}
            </>
          )}
    </>
  );
}

function Trend({ kind, days }: { kind: PeriodKind; days: Day[] }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const [metric, setMetric] = useState<Metric>('feeds');
  const M = metricInfo(t);
  const m = M[metric];
  return (
    <Card>
      <Segmented label={t.hub.reports.chart} value={metric} onChange={setMetric} options={METRICS.map((value) => ({ value, label: M[value].label }))} />
      <ColumnChart key={metric} data={trendColumns(kind, days, m, lang, f.digits)} color={tones[m.tone]} title={m.title} format={(v) => f.digits(Math.round(v * 10) / 10)} />
      <Text style={styles.sub}>{m.title}</Text>
    </Card>
  );
}

/** Every number, with its daily average for a week or a month. */
function Details({ rep }: { rep: Report }) {
  const t = useT();
  const f = useFormat();
  const R = t.hub.reports;
  const { avgDays } = rep;
  const rows = detailRows(rep.list, rep.totals, rep.avgOf, avgDays, t, f.digits);
  return (
    <View style={styles.group}>
      <Text style={styles.section}>{R.details}</Text>
      <View style={styles.table}>
        {avgDays > 0 ? (
          <View style={[styles.line, styles.head]}>
            <Text style={[styles.cell, styles.headText]}>{R.what}</Text>
            <Text style={[styles.num, styles.headText]}>{R.total}</Text>
            <Text style={[styles.num, styles.headText]}>{R.average}</Text>
          </View>
        ) : null}
        {rows.map((r, i) => (
          <View key={i} style={[styles.line, r.first && i > 0 && styles.divider]}>
            <View style={styles.cell}>
              <View style={[styles.dot, r.first && { backgroundColor: tones[r.tone] }]} />
              <Text style={styles.rowLabel}>{r.label}</Text>
            </View>
            <Text style={[styles.num, styles.strong]}>{r.value}</Text>
            {avgDays > 0 ? <Text style={styles.num}>{r.avg ?? '–'}</Text> : null}
          </View>
        ))}
      </View>
      <Text style={styles.sub}>{R.countedNote}</Text>
    </View>
  );
}

function ByDay({ days, onPick }: { days: Day[]; onPick: (start: number) => void }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  return (
    <View style={styles.group}>
      <Text style={styles.section}>{t.hub.reports.byDay}</Text>
      <View style={styles.table}>
        {days.map(({ start, totals }, i) => (
          <Pressable key={start} accessibilityRole="button" onPress={() => onPick(start)} style={[styles.day, i > 0 && styles.divider]}>
            <View style={styles.cell}>
              <Text style={styles.rowLabel}>{dayLabel(start, lang, { weekday: 'long', day: 'numeric', month: 'short' })}</Text>
              <View style={styles.parts}>
                {dayParts(totals, t).map((p) => (
                  <View key={p.key} style={styles.part}>
                    <View style={[styles.dotSmall, { backgroundColor: tones[p.tone] }]} />
                    <Text style={styles.sub}>{f.digits(p.text)}</Text>
                  </View>
                ))}
              </View>
            </View>
            <Text style={styles.arrowText}>{t.dir === 'rtl' ? '‹' : '›'}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 4 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 28, color: colors.text },
  off: { opacity: 0.3 },
  name: { flex: 1, alignItems: 'center' },
  nameText: { fontSize: 16, fontWeight: '700', color: colors.text },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  body: { fontSize: 15, lineHeight: 21, color: colors.muted },
  group: { gap: 10 },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  table: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  head: { borderBottomWidth: 1, borderBottomColor: colors.border },
  headText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  cell: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  num: { minWidth: 64, textAlign: 'right', fontSize: 15, color: colors.muted },
  strong: { fontWeight: '800', color: colors.text },
  rowLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'transparent' },
  dotSmall: { width: 6, height: 6, borderRadius: 3 },
  day: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  parts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, flexBasis: '100%' },
  part: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
