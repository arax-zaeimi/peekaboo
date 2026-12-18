import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ageOf, GROWTH_MAX_MONTHS, isPet, percentile, type Baby, type Entry, type GrowthMeasure } from '../../../../src/shared/care';
import { ageGuide, MILESTONES } from '../../../../src/shared/care-content';
import { deleteEntry, useEntries, useSaveEntry } from '../../../../src/client/lib/care-store';
import { describeEntry } from '../../../../src/client/lib/describe';
import { growthSeries } from '../../../../src/client/lib/growth-series';
import { GrowthChart } from '../../../src/charts';
import { openLog } from '../../../src/editing';
import { AskBox, InsightCard } from '../../../src/insights';
import { ForBaby } from '../../../src/for-baby';
import { PetWeight } from '../../../src/pet-weight';
import { errorText, useFormat, useLang, useT } from '../../../src/i18n';
import { tones } from '../../../src/tones';
import { Button, Card, colors, ErrorText, Heading, Segmented } from '../../../src/ui';

/** Growth: the WHO percentile chart, measurements, an age guide and milestones. */
export default function Growth() {
  return <ForBaby>{(baby) => (isPet(baby) ? <PetWeight baby={baby} /> : <GrowthFor baby={baby} />)}</ForBaby>;
}

function GrowthFor({ baby }: { baby: Baby }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const router = useRouter();
  const G = t.hub.growth;
  const [measure, setMeasure] = useState<GrowthMeasure>('weight');
  const { entries } = useEntries(baby.id, { all: ['growth', 'milestone'] });
  const age = ageOf(baby.birthDate);
  const growth = (entries ?? []).filter((e) => e.data.type === 'growth').sort((a, b) => a.at - b.at);
  const done = new Map((entries ?? []).filter((e) => e.data.type === 'milestone').map((e) => [(e.data as { key: string }).key, e]));
  const { points, curves, maxMonths, latest, pct } = growthSeries(baby, growth, measure);
  const unit = G.unit[measure]!;
  const add = () => openLog(router, { type: 'growth' });

  return (
    <>
      <Heading title={G.title} sub={baby.name} />
      <Button title={G.add} onPress={add} />

      <Card>
        <Segmented label={G.title} value={measure} onChange={setMeasure} options={[{ value: 'weight', label: G.weight }, { value: 'length', label: G.length }, { value: 'head', label: G.head }]} />
        {latest ? (
          <View style={styles.latest}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sub}>{G.latest} · {f.shortDate(new Date(latest.e.at))}</Text>
              <Text style={styles.big}>{f.digits(latest.value)} <Text style={styles.unit}>{unit}</Text></Text>
            </View>
            {pct !== null ? <Text style={styles.pill}>{f.digits(G.percentile(pct))}</Text> : null}
          </View>
        ) : null}
        {!baby.sex ? (
          <Text style={styles.note}>{G.noSex}</Text>
        ) : age.exactMonths > GROWTH_MAX_MONTHS + 1 && !points.length ? (
          <Text style={styles.note}>{G.over}</Text>
        ) : (
          <>
            <GrowthChart
              curves={curves} unit={unit} maxMonths={maxMonths} title={G.pctAria(G[measure])} color={tones.growth}
              points={points.map((p) => ({
                months: p.months, value: p.value,
                tip: `${f.digits(p.value)} ${unit} · ${t.age(Math.floor(p.months))}${baby.sex ? ` · ${f.digits(G.percentile(percentile(measure, baby.sex, p.months, p.value) ?? 0))}` : ''}`,
              }))}
            />
            <Text style={[styles.sub, styles.center]}>{G.ageAxis}</Text>
          </>
        )}
        <Text style={styles.sub}>{G.chartNote}</Text>
      </Card>

      <View style={styles.group}>
        <Text style={styles.section}>{G.history}</Text>
        {entries && !growth.length ? (
          <Text style={styles.note}>{G.none}</Text>
        ) : (
          <View style={styles.table}>
            {growth.slice().reverse().map((e, i) => (
              <Pressable key={e.id} accessibilityRole="button" onPress={() => openLog(router, { type: 'growth', entry: e })} style={[styles.line, i > 0 && styles.divider]}>
                <Text style={styles.lineText}>{describeEntry(e, t, f.digits)}</Text>
                <Text style={styles.sub}>{f.shortDate(new Date(e.at))}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <InsightCard baby={baby} />
      <AskBox baby={baby} />

      <Card title={G.thisMonth}>
        {ageGuide(age.months)[lang].map((x) => (
          <View key={x} style={styles.guide}>
            <View style={styles.bullet} />
            <Text style={styles.guideText}>{x}</Text>
          </View>
        ))}
      </Card>

      <Milestones baby={baby} done={done} months={age.exactMonths} />
    </>
  );
}

function Milestones({ baby, done, months }: { baby: Baby; done: Map<string, Entry>; months: number }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const save = useSaveEntry();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  // The groups around the baby's age: the last one reached and the next two.
  const firstAhead = MILESTONES.findIndex((g) => g.months > months);
  const start = firstAhead === -1 ? MILESTONES.length - 2 : Math.max(0, firstAhead - 1);
  const groups = MILESTONES.slice(start, start + 3);
  const toggle = async (key: string) => {
    setBusy(key);
    setError('');
    try {
      const e = done.get(key);
      if (e) await deleteEntry(e.id);
      else await save({ babyId: baby.id, at: Date.now(), end: null, data: { type: 'milestone', key } });
    } catch (ex) { setError(errorText(ex, t)); }
    setBusy(null);
  };
  return (
    <View style={styles.group}>
      <Text style={styles.section}>{t.hub.growth.milestones}</Text>
      <Text style={styles.sub}>{t.hub.growth.milestonesNote}</Text>
      <ErrorText text={error} />
      {groups.map((g) => (
        <View key={g.months} style={styles.table}>
          <Text style={styles.groupTitle}>{t.hub.growth.byAge(t.age(g.months))}</Text>
          {g.items.map((m) => {
            const e = done.get(m.key);
            return (
              <Pressable key={m.key} accessibilityRole="checkbox" accessibilityState={{ checked: !!e, busy: busy === m.key }} disabled={busy === m.key} onPress={() => void toggle(m.key)} style={[styles.line, styles.divider]}>
                <View style={[styles.check, e && { backgroundColor: tones.milestone, borderColor: tones.milestone }]}>{e ? <Text style={styles.tick}>✓</Text> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.lineText, e && { color: colors.muted }]}>{m[lang]}</Text>
                  <Text style={styles.sub}>{t.hub.growth.areas[m.area]}{e ? ` · ${f.shortDate(new Date(e.at))}` : ''}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  note: { fontSize: 15, lineHeight: 21, color: colors.muted },
  center: { textAlign: 'center' },
  latest: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  big: { fontSize: 30, fontWeight: '800', color: colors.text },
  unit: { fontSize: 18, fontWeight: '600', color: colors.muted },
  pill: { fontSize: 14, fontWeight: '700', color: colors.text, backgroundColor: `${tones.growth}26`, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4, overflow: 'hidden' },
  group: { gap: 10 },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  table: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  lineText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  groupTitle: { fontSize: 16, fontWeight: '800', color: colors.text, paddingHorizontal: 14, paddingVertical: 12 },
  guide: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 8, backgroundColor: tones.growth },
  guideText: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.text },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  tick: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
