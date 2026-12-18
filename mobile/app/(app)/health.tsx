import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { isPet, type Baby, type Entry } from '../../../src/shared/care';
import { PROVINCE_NAMES, SCHEDULE_SOURCE, VACCINE_NAMES } from '../../../src/shared/care-content';
import { deleteEntry, useEntries, useSaveEntry } from '../../../src/client/lib/care-store';
import { describeEntry } from '../../../src/client/lib/describe';
import { vaccinePlan, type PlannedVisit } from '../../../src/client/lib/vaccines';
import { openLog } from '../../src/editing';
import { ForBaby } from '../../src/for-baby';
import { PetHealth } from '../../src/pet-health';
import { errorText, useFormat, useLang, useT } from '../../src/i18n';
import { tones } from '../../src/tones';
import { Button, Card, colors, ErrorText, Heading, LinkButton } from '../../src/ui';

/** Health: the province's vaccine schedule, medicine and temperature. */
export default function Health() {
  return <ForBaby>{(baby) => (isPet(baby) ? <PetHealth baby={baby} /> : <HealthFor baby={baby} />)}</ForBaby>;
}

function HealthFor({ baby }: { baby: Baby }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const router = useRouter();
  const H = t.hub.health;
  const { entries } = useEntries(baby.id, { all: ['vaccine', 'med', 'temp'] });
  const save = useSaveEntry();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const list = entries ?? [];
  const plan = vaccinePlan(baby, list);
  const names = (v: PlannedVisit) => v.vaccines.map((x) => VACCINE_NAMES[x]?.[lang] ?? x);

  const toggle = async (v: PlannedVisit) => {
    setBusy(v.key);
    setError('');
    try {
      if (v.given) await deleteEntry(v.given.id);
      else await save({ babyId: baby.id, at: Date.now(), end: null, data: { type: 'vaccine', key: v.key } });
    } catch (e) { setError(errorText(e, t)); }
    setBusy(null);
  };

  // The latest dose of each medicine, and the latest temperature.
  const meds = new Map<string, Entry>();
  for (const e of list.filter((x) => x.data.type === 'med').sort((a, b) => b.at - a.at)) {
    const name = (e.data as { name: string }).name.trim().toLowerCase();
    if (!meds.has(name)) meds.set(name, e);
  }
  const lastTemp = list.filter((x) => x.data.type === 'temp').sort((a, b) => b.at - a.at)[0];
  const status = (v: PlannedVisit): [string, string] =>
    v.status === 'given' ? ['#2e9d5b', H.given(f.shortDate(new Date(v.given!.at)))]
      : v.status === 'overdue' ? [tones.vaccine, H.overdue]
        : v.status === 'due' ? [colors.primary, H.due]
          : [colors.muted, H.upcoming(f.shortDate(v.date))];

  return (
    <>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={H.title} sub={baby.name} />

      <View style={styles.group}>
        <Text style={styles.section}>{H.vaccines}</Text>
        {!baby.province ? (
          <Card title={H.pickProvince}><Button title={H.setProvince} onPress={() => router.push('/babies')} /></Card>
        ) : (
          <>
            <Text style={styles.sub}>{H.scheduleFor(PROVINCE_NAMES[baby.province][lang])}</Text>
            {plan.map((v) => {
              const [color, text] = status(v);
              return (
                <View key={v.key} style={[styles.visit, v.status === 'overdue' && { borderColor: `${tones.vaccine}80` }, v.status === 'due' && { borderColor: `${colors.primary}80` }]}>
                  <View style={styles.visitTop}>
                    <Text style={styles.visitTitle}>{f.digits(H.at(v.months))}</Text>
                    <Text style={[styles.pill, { color, backgroundColor: `${color}1f` }]}>{text}</Text>
                  </View>
                  {names(v).map((n, i) => <Text key={i} style={styles.sub}>{n}</Text>)}
                  <Button title={v.given ? H.undo : H.markGiven} variant={v.given || v.status === 'upcoming' ? 'outline' : 'primary'} busy={busy === v.key} onPress={() => void toggle(v)} />
                </View>
              );
            })}
            <ErrorText text={error} />
            <Text style={styles.sub}>{H.alsoAsk}</Text>
            <Text style={styles.sub}>{H.source}</Text>
            <LinkButton title={H.sourceLink} onPress={() => void Linking.openURL(SCHEDULE_SOURCE.url)} />
          </>
        )}
      </View>

      <View style={styles.group}>
        <Text style={styles.section}>{H.meds}</Text>
        <View style={styles.two}>
          <View style={styles.half}><Button title={H.logMed} variant="outline" onPress={() => openLog(router, { type: 'med' })} /></View>
          <View style={styles.half}><Button title={H.logTemp} variant="outline" onPress={() => openLog(router, { type: 'temp' })} /></View>
        </View>
        {meds.size || lastTemp ? (
          <View style={styles.table}>
            {lastTemp ? (
              <Row text={H.lastTemp(f.digits(describeEntry(lastTemp, t, f.digits)), f.timeAgo(lastTemp.at))} onPress={() => openLog(router, { type: 'temp', entry: lastTemp })} />
            ) : null}
            {[...meds.values()].map((e, i) => (
              <Row key={e.id} first={!lastTemp && i === 0} text={H.lastDose(describeEntry(e, t, f.digits), f.timeAgo(e.at))} sub={f.dateTime(new Date(e.at))} onPress={() => openLog(router, { type: 'med', entry: e })} />
            ))}
          </View>
        ) : <Text style={styles.sub}>{H.noMeds}</Text>}
        <Text style={styles.sub}>{H.safety}</Text>
      </View>
    </>
  );
}

function Row({ text, sub, first = true, onPress }: { text: string; sub?: string; first?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.line, !first && styles.divider]}>
      <Text style={styles.lineText}>{text}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  visit: { gap: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  visitTop: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  visitTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  pill: { fontSize: 12, fontWeight: '700', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' },
  two: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  table: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, overflow: 'hidden' },
  line: { gap: 2, paddingHorizontal: 14, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  lineText: { fontSize: 15, fontWeight: '600', color: colors.text },
});
