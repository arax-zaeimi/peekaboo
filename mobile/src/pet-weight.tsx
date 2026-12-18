// A pet's weight: the latest weigh-in, how it changed, and the history.
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Baby } from '../../src/shared/care';
import { weightChange, weightPoints } from '../../src/shared/pets';
import { useEntries } from '../../src/client/lib/care-store';
import { DAY } from '../../src/client/lib/today';
import { WeightChart } from './charts';
import { openLog } from './editing';
import { useFormat, useT } from './i18n';
import { useNow } from './now';
import { tones } from './tones';
import { Button, Card, colors, Heading } from './ui';

export function PetWeight({ baby }: { baby: Baby }) {
  const t = useT();
  const f = useFormat();
  const router = useRouter();
  const W = t.hub.pets.weight;
  const now = useNow(60_000);
  const { entries } = useEntries(baby.id, { all: ['weight'] });
  const points = useMemo(() => weightPoints(entries ?? []), [entries]);
  const latest = points[points.length - 1];
  const c30 = weightChange(points, 30), c90 = weightChange(points, 90);
  const young = Date.now() - new Date(`${baby.birthDate}T12:00`).getTime() < 365 * DAY;
  const when = (at: number) => f.shortDate(new Date(at));
  const kg = (v: number) => f.digits(Math.round(v * 100) / 100);
  const add = () => openLog(router, { type: 'weight' });

  return (
    <>
      <Heading title={W.title} sub={baby.name} />
      <Button title={W.add} onPress={add} />

      {entries && !latest ? <Card title={W.title}><Text style={styles.sub}>{W.empty}</Text></Card> : null}
      {latest ? (
        <>
          <View style={styles.row}>
            <View style={styles.tile}>
              <Text style={styles.label}>{W.latest}</Text>
              <Text style={styles.big}>{kg(latest.kg)} kg</Text>
              <Text style={styles.sub}>{when(latest.at)}</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.label}>{W.scoreLabel}</Text>
              <Text style={styles.big}>{latest.bcs ? f.digits(`${latest.bcs}/9`) : '–'}</Text>
              {latest.bcs ? <Text style={styles.sub}>{W.scoreNote}</Text> : null}
            </View>
          </View>
          {c30 !== null || c90 !== null ? (
            <Card>
              {c30 !== null ? <Text style={styles.change}>{f.digits(W.change(c30, 30))}</Text> : null}
              {c90 !== null ? <Text style={styles.change}>{f.digits(W.change(c90, 90))}</Text> : null}
            </Card>
          ) : null}
          {young ? <Text style={styles.sub}>{W.young}</Text> : null}
          <Card title={W.chart}>
            <WeightChart points={points.map((p) => ({ at: p.at, value: p.kg, tip: `${when(p.at)} · ${kg(p.kg)} kg` }))} unit="kg" title={W.chart} dateLabel={when} now={now} color={tones.weight} />
          </Card>
          <View style={styles.group}>
            <Text style={styles.section}>{W.history}</Text>
            <View style={styles.table}>
              {points.slice().reverse().map((p, i) => (
                <Pressable key={p.id} accessibilityRole="button" onPress={() => openLog(router, { type: 'weight', entry: (entries ?? []).find((e) => e.id === p.id) })} style={[styles.line, i > 0 && styles.divider]}>
                  <Text style={styles.name}>{kg(p.kg)} kg{p.bcs ? ` · ${f.digits(`${p.bcs}/9`)}` : ''}</Text>
                  <Text style={styles.sub}>{when(p.at)}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, gap: 2, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  big: { fontSize: 24, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  change: { fontSize: 15, fontWeight: '600', color: colors.text },
  group: { gap: 10 },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  table: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
});
