// Today for a pet: anything worth a call to the vet, one-tap logging, what is due, today's totals, the week and the timeline.
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { summarize, totalsOf, type Baby, type Entry, type EntryType } from '../../src/shared/care';
import { dueNow, petWatch, shotStatuses, weightPoints, type Flag } from '../../src/shared/pets';
import { selectBaby, useEntries, usePlans, useSaveEntry } from '../../src/client/lib/care-store';
import { describeEntry } from '../../src/client/lib/describe';
import { flagText, petAge, petChart, petSnapshot, petTiles, PET_METRICS, type PetMetric } from '../../src/client/lib/pet-view';
import { DAY, startOfDay } from '../../src/client/lib/today';
import { Approvals } from './approvals';
import { ColumnChart } from './charts';
import { openLog } from './editing';
import { errorText, useFormat, useLang, useT } from './i18n';
import { InsightCard } from './insights';
import { useNow } from './now';
import { DueRow, useMarkDone } from './pet-plans';
import { Quick, Since, Timeline, Timer } from './today-parts';
import { tones } from './tones';
import { TotalGrid } from './total-grid';
import { Button, Card, Chip, colors, Segmented } from './ui';

const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export function PetToday({ baby, babies }: { baby: Baby; babies: Baby[] }) {
  const t = useT();
  const f = useFormat();
  const router = useRouter();
  const P = t.hub.pets;
  const save = useSaveEntry();
  const markDone = useMarkDone(baby);
  const now = useNow(15_000);
  const today = startOfDay(now);
  const species = baby.pet?.species ?? 'other';
  // The window only moves at midnight, so it doesn't refetch every tick.
  const { entries } = useEntries(baby.id, { from: today - 6 * DAY, to: today + 2 * DAY });
  const { entries: weights } = useEntries(baby.id, { all: ['weight'] });
  const { entries: shots } = useEntries(baby.id, { all: ['shot'] });
  const { entries: doses } = useEntries(baby.id, { from: today - 390 * DAY, to: today + 2 * DAY, types: ['med', 'groom'] });
  const { plans } = usePlans(baby.id);
  const [failed, setFailed] = useState('');

  const list = entries ?? [];
  const snap = petSnapshot(list, today);
  const points = useMemo(() => weightPoints(weights ?? []), [weights]);
  const flags = useMemo(() => petWatch(baby.birthDate, list, points, now), [baby.birthDate, list, points, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const dues = useMemo(() => dueNow(plans ?? [], doses ?? [], now), [plans, doses, now]);
  const gaps = shotStatuses(species, shots ?? [], now).filter((x) => x.state === 'overdue' || x.state === 'soon');
  const overdueShots = gaps.filter((x) => x.state === 'overdue').length;
  const week = summarize(list, 7, now);
  const latest = points[points.length - 1];

  const open = (target: { type?: EntryType; entry?: Entry }) => openLog(router, target);
  const describe = (e: Entry) => describeEntry(e, t, f.digits);
  const since = (at: number | null, raw = false) => {
    if (!at) return t.hub.today.noneYet;
    const mins = Math.max(0, Math.round((now - at) / 60_000));
    return f.digits(raw ? t.hub.dur(mins) : t.hub.today.ago(t.hub.dur(mins)));
  };
  const stopWalk = async (e: Entry) => {
    setFailed('');
    try { await save({ id: e.id, babyId: e.babyId, at: e.at, end: Math.max(e.at, Date.now()), data: e.data }); } catch (ex) { setFailed(errorText(ex, t)); }
  };
  const toggleWalk = async () => {
    if (snap.runningWalk) return stopWalk(snap.runningWalk);
    setFailed('');
    try { await save({ babyId: baby.id, at: Date.now(), end: null, data: { type: 'walk' } }); } catch (ex) { setFailed(errorText(ex, t)); }
  };

  return (
    <>
      <View style={styles.header}>
        <Text style={styles.muted}>{t.hub.today.greeting(new Date(now).getHours())}</Text>
        <Text style={styles.title} accessibilityRole="header">{baby.name}</Text>
        <Text style={styles.muted}>
          {[P.species[species], baby.pet?.breed, P.today.old(f.digits(petAge(baby.birthDate, t, now))), latest && `${f.digits(latest.kg)} kg`].filter(Boolean).join(' · ')}
        </Text>
      </View>

      <Approvals />

      {babies.length > 1 ? (
        <View style={styles.row}>{babies.map((b) => <Chip key={b.id} title={b.kind === 'pet' ? `🐾 ${b.name}` : b.name} on={b.id === baby.id} onPress={() => selectBaby(b.id)} />)}</View>
      ) : null}

      {flags.length > 0 ? <WatchCard baby={baby} flags={flags} /> : null}

      {snap.runningWalk ? <Timer e={snap.runningWalk} describe={describe} onStop={() => void stopWalk(snap.runningWalk!)} onEdit={() => open({ type: 'walk', entry: snap.runningWalk })} /> : null}
      {failed ? <Text style={styles.error}>{failed}</Text> : null}

      <View style={styles.row}>
        <Quick glyph="🦴" label={P.today.quick.meal} onPress={() => open({ type: 'meal' })} />
        <Quick glyph={snap.runningWalk ? '■' : '🐾'} label={snap.runningWalk ? P.today.stopWalk : P.today.quick.walk} active={!!snap.runningWalk} onPress={() => void toggleWalk()} />
        <Quick glyph="🚽" label={P.today.quick.potty} onPress={() => open({ type: 'potty' })} />
        <Quick glyph="💧" label={P.today.quick.water} onPress={() => open({ type: 'water' })} />
        <Quick glyph="＋" label={t.hub.today.more} onPress={() => open({})} />
      </View>

      <View style={styles.group}>
        <View style={styles.sectionRow}>
          <Text style={styles.section}>{P.today.careTitle}</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/health')} hitSlop={8}><Text style={styles.link}>{P.today.manage}</Text></Pressable>
        </View>
        {dues.length ? (
          <Card>{dues.map((d) => <DueRow key={`${d.plan.id}-${d.slot ?? 0}`} due={d} now={now} onDone={() => void markDone(d.plan)} />)}</Card>
        ) : <Text style={styles.body}>{P.today.nothingDue}</Text>}
      </View>

      <View style={styles.row}>
        <Since label={P.today.lastMeal} value={since(snap.lastMeal?.at ?? null)} detail={snap.lastMeal ? describe(snap.lastMeal) : undefined} onPress={snap.lastMeal ? () => open({ type: 'meal', entry: snap.lastMeal }) : undefined} />
        <Since label={P.today.lastBathroom} value={since(snap.lastPotty?.at ?? null)} detail={snap.lastPotty ? describe(snap.lastPotty) : undefined} onPress={snap.lastPotty ? () => open({ type: 'potty', entry: snap.lastPotty }) : undefined} />
        <Since label={snap.runningWalk ? P.today.walkingNow : P.today.lastWalk} value={since(snap.runningWalk?.at ?? snap.lastWalk?.at ?? null, !!snap.runningWalk)} onPress={snap.lastWalk ? () => open({ type: 'walk', entry: snap.lastWalk }) : undefined} />
      </View>

      {gaps.length > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/health')} style={[styles.banner, overdueShots > 0 && styles.bannerLate]}>
          <Text style={styles.bannerText}>{overdueShots ? P.today.shotsOverdue(overdueShots) : P.today.shotsSoon(gaps.length)}</Text>
          <Text style={styles.link}>{P.today.seeHealth}</Text>
        </Pressable>
      ) : null}

      <View style={styles.group}>
        <Text style={styles.section}>{t.hub.today.totals}</Text>
        <TotalGrid tiles={petTiles(totalsOf(snap.todays), t, f.digits)} />
      </View>

      <InsightCard baby={baby} compact />

      <WeekCard week={week} />

      <Timeline baby={baby} today={today} todays={entries === null ? null : snap.todays} describe={describe} open={open} />
    </>
  );
}

/** What in the last days is worth a call to the vet, with a button to make the call. */
export function WatchCard({ baby, flags }: { baby: Baby; flags: Flag[] }) {
  const t = useT();
  const f = useFormat();
  const P = t.hub.pets;
  const species = baby.pet?.species ?? 'other';
  const urgent = flags.some((x) => x.level === 'urgent');
  const vet = baby.pet?.vet, er = baby.pet?.emergencyVet;
  const toxin = flags.some((x) => x.sign === 'ate-toxin');
  return (
    <View accessibilityRole="alert" style={[styles.watch, urgent ? styles.watchUrgent : styles.watchSoft]}>
      <Text style={styles.watchTitle}>{urgent ? '⚠️ ' : '👀 '}{P.today.watchTitle}</Text>
      {flags.map((x, i) => (
        <View key={`${x.id}-${i}`} style={styles.item}>
          <View style={[styles.bullet, { backgroundColor: x.level === 'urgent' ? colors.danger : '#d98a2b' }]} />
          <Text style={[styles.itemText, x.level === 'urgent' && { fontWeight: '700' }]}>{flagText(x, t, species, f.digits)}</Text>
        </View>
      ))}
      {vet?.phone ? <Button title={`📞 ${P.today.callVet(vet.name)}`} variant={urgent ? 'outline' : 'primary'} onPress={() => void Linking.openURL(tel(vet.phone!))} /> : null}
      {er?.phone ? <Button title={`📞 ${P.today.callEmergency}`} variant={urgent ? 'primary' : 'outline'} onPress={() => void Linking.openURL(tel(er.phone!))} /> : null}
      {!vet?.phone && !er?.phone ? <Text style={styles.sub}>{P.today.noVetPhone}</Text> : null}
      {toxin ? <Text style={[styles.sub, { fontWeight: '700', color: colors.text }]}>{P.card.poison}</Text> : null}
      <Text style={styles.sub}>{P.today.watchSub}</Text>
    </View>
  );
}

/** The last seven days as columns: meals, walking time, bathroom visits or water checks. */
function WeekCard({ week }: { week: ReturnType<typeof summarize> }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const [metric, setMetric] = useState<PetMetric>('meals');
  const { data, tone, title } = petChart(week, metric, t, lang, f.digits);
  return (
    <Card title={t.hub.pets.today.week}>
      <Segmented label={t.hub.pets.today.week} value={metric} onChange={setMetric} options={PET_METRICS.map((m) => ({ value: m, label: t.hub.pets.chart.labels[m]! }))} />
      <ColumnChart key={metric} data={data} color={tones[tone === 'feed' ? 'meal' : tone === 'diaper' ? 'potty' : tone === 'growth' ? 'walk' : 'water']} title={title} format={(v) => f.digits(metric === 'walks' ? t.hub.dur(v) : String(Math.round(v)))} />
      <Text style={styles.sub}>{title}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { gap: 2 },
  title: { fontSize: 30, fontWeight: '800', color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
  body: { fontSize: 15, lineHeight: 22, color: colors.muted },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  error: { color: colors.danger, fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  group: { gap: 10 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  bannerLate: { borderColor: '#d9534f66', backgroundColor: '#d9534f14' },
  bannerText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  watch: { gap: 10, borderWidth: 1, borderRadius: 16, padding: 14 },
  watchSoft: { borderColor: '#d98a2b66', backgroundColor: '#d98a2b1a' },
  watchUrgent: { borderColor: '#d9534f66', backgroundColor: '#d9534f14' },
  watchTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  item: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
  itemText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
});
