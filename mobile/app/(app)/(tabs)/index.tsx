import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ageOf, isTimed, totalsOf, type Baby, type Entry, type EntryType } from '../../../../src/shared/care';
import { selectBaby, useBabies, useCareSync, useEntries, useSaveEntry } from '../../../../src/client/lib/care-store';
import { describeEntry, sideName } from '../../../../src/client/lib/describe';
import { totalTiles } from '../../../../src/client/lib/total-tiles';
import { dayAfter, dayBefore, DAY, snapshot, startOfDay } from '../../../../src/client/lib/today';
import { errorText, useFormat, useT } from '../../../src/i18n';
import { openLog } from '../../../src/editing';
import { useNow } from '../../../src/now';
import { useSession } from '../../../src/session';
import { Card, Chip, colors, Loading, Screen } from '../../../src/ui';

/** Today: what is happening now, one-tap logging, today's totals and the day's records. */
export default function Today() {
  const t = useT();
  const session = useSession();
  useCareSync(session);
  const { babies, baby } = useBabies();
  if (!babies) return <Loading />;
  if (!baby) return <Screen top><Text style={styles.body}>{t.hub.nav.addBaby}</Text></Screen>;
  return <TodayFor baby={baby} babies={babies} />;
}

function TodayFor({ baby, babies }: { baby: Baby; babies: Baby[] }) {
  const t = useT();
  const f = useFormat();
  const router = useRouter();
  const save = useSaveEntry();
  const now = useNow(15_000);
  const today = startOfDay(now);
  // The window only moves at midnight, so it doesn't refetch every tick.
  const { entries } = useEntries(baby.id, { from: today - 6 * DAY, to: today + 2 * DAY });
  const { runningSleep, running, lastFeed, lastDiaper, awakeSince, todays } = snapshot(entries ?? [], today);
  const age = ageOf(baby.birthDate, now);
  const [failed, setFailed] = useState('');
  const open = (target: { type?: EntryType; entry?: Entry }) => openLog(router, target);

  const stop = async (e: Entry) => {
    setFailed('');
    try { await save({ id: e.id, babyId: e.babyId, at: e.at, end: Math.max(e.at, Date.now()), data: e.data }); } catch (ex) { setFailed(errorText(ex, t)); }
  };
  const ageText = age.months === 0
    ? `${f.digits(age.weeks ? age.weeks : age.days)} ${t.dir === 'rtl' ? (age.weeks ? 'هفته' : 'روز') : age.weeks ? (age.weeks === 1 ? 'week' : 'weeks') : age.days === 1 ? 'day' : 'days'}`
    : t.age(age.months);
  const since = (at: number | null, raw = false) => {
    if (!at) return t.hub.today.noneYet;
    const mins = Math.max(0, Math.round((now - at) / 60_000));
    return f.digits(raw ? t.hub.dur(mins) : t.hub.today.ago(t.hub.dur(mins)));
  };
  const describe = (e: Entry) => describeEntry(e, t, f.digits);

  return (
    <Screen top>
      <View style={styles.header}>
        <Text style={styles.muted}>{t.hub.today.greeting(new Date(now).getHours())}</Text>
        <Text style={styles.title} accessibilityRole="header">{baby.name}</Text>
        <Text style={styles.muted}>{age.days === 0 ? t.hub.today.bornToday : t.hub.today.born(ageText)}</Text>
      </View>

      {babies.length > 1 ? (
        <View style={styles.row}>{babies.map((b) => <Chip key={b.id} title={b.name} on={b.id === baby.id} onPress={() => selectBaby(b.id)} />)}</View>
      ) : null}

      {running.map((e) => <Timer key={e.id} e={e} describe={describe} onStop={() => void stop(e)} onEdit={() => open({ type: e.data.type, entry: e })} />)}
      {failed ? <Text style={styles.error}>{failed}</Text> : null}

      <View style={styles.row}>
        <Quick glyph="🍼" label={t.hub.types.feed!} onPress={() => open({ type: 'feed' })} />
        <Quick glyph={runningSleep ? '■' : '🌙'} label={runningSleep ? t.hub.today.stop : t.hub.types.sleep!} active={!!runningSleep} onPress={() => (runningSleep ? void stop(runningSleep) : open({ type: 'sleep' }))} />
        <Quick glyph="🧷" label={t.hub.types.diaper!} onPress={() => open({ type: 'diaper' })} />
        <Quick glyph="＋" label={t.hub.today.more} onPress={() => open({})} />
      </View>

      <View style={styles.row}>
        <Since label={t.hub.today.lastFeed} value={since(lastFeed?.at ?? null)} detail={lastFeed ? describe(lastFeed) : undefined} onPress={lastFeed ? () => open({ type: 'feed', entry: lastFeed }) : undefined} />
        <Since label={runningSleep ? t.hub.today.asleep : t.hub.today.awake} value={since(runningSleep ? runningSleep.at : awakeSince, true)} />
        <Since label={t.hub.today.lastDiaper} value={since(lastDiaper?.at ?? null)} detail={lastDiaper ? describe(lastDiaper) : undefined} onPress={lastDiaper ? () => open({ type: 'diaper', entry: lastDiaper }) : undefined} />
      </View>

      <Text style={styles.section}>{t.hub.today.totals}</Text>
      <View style={styles.tiles}>
        {totalTiles(totalsOf(todays), t, f.digits).map((x) => (
          <View key={x.key} style={styles.tile}>
            <Text style={styles.tileLabel}>{x.label}</Text>
            <Text style={styles.tileValue}>{x.value}</Text>
            {x.sub ? <Text style={styles.tileSub}>{x.sub}</Text> : null}
          </View>
        ))}
      </View>

      <Timeline baby={baby} today={today} todays={entries === null ? null : todays} describe={describe} open={open} />
    </Screen>
  );
}

function Quick({ glyph, label, onPress, active }: { glyph: string; label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.quick, active && styles.quickOn, pressed && { opacity: 0.7 }]}>
      <Text style={styles.glyph}>{glyph}</Text>
      <Text style={styles.quickLabel}>{label}</Text>
    </Pressable>
  );
}

function Since({ label, value, detail, onPress }: { label: string; value: string; detail?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} style={styles.since}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.sinceValue}>{value}</Text>
      {detail ? <Text style={styles.tileSub} numberOfLines={1}>{detail}</Text> : null}
    </Pressable>
  );
}

function Timer({ e, describe, onStop, onEdit }: { e: Entry; describe: (e: Entry) => string; onStop: () => void; onEdit: () => void }) {
  const t = useT();
  const f = useFormat();
  const tick = useNow(1000);
  const sleep = e.data.type === 'sleep';
  return (
    <View style={[styles.timer, { backgroundColor: sleep ? '#4b3a8f' : '#b5651d' }]}>
      <Pressable onPress={onEdit} accessibilityRole="button" style={{ flex: 1 }}>
        <Text style={styles.timerWhat}>
          {sleep ? t.hub.today.sleepingNow : e.data.type === 'feed' && e.data.kind === 'breast' ? t.hub.today.feedingNow(sideName(t, e.data.side)) : describe(e)}
        </Text>
        <Text style={styles.timerClock}>{f.clock(Math.max(0, (tick - e.at) / 1000))}</Text>
      </Pressable>
      <Pressable onPress={onStop} accessibilityRole="button" style={styles.stop}><Text style={styles.stopText}>{t.hub.today.stop}</Text></Pressable>
    </View>
  );
}

/** Every record of one day, newest first. The arrows step back through earlier days, so any record can be found and changed. */
function Timeline({ baby, today, todays, describe, open }: { baby: Baby; today: number; todays: Entry[] | null; describe: (e: Entry) => string; open: (t: { type?: EntryType; entry?: Entry }) => void }) {
  const t = useT();
  const f = useFormat();
  const [day, setDay] = useState(today);
  const isToday = day >= today;
  // Today's records come from the screen; earlier days are fetched when shown.
  const past = useEntries(isToday ? undefined : baby.id, { from: day, to: dayAfter(day) });
  const list = isToday ? todays : past.entries && past.entries.filter((e) => e.at >= day && e.at < dayAfter(day)).sort((a, b) => b.at - a.at);
  const name = isToday ? t.hub.today.todayLabel : day === dayBefore(today) ? t.hub.today.yesterdayLabel : f.shortDate(new Date(day));

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.sectionRow}>
        <Text style={styles.section}>{t.hub.today.timeline}</Text>
        <Chip title={`＋ ${t.hub.types.note}`} onPress={() => open({ type: 'note' })} />
      </View>
      <View style={styles.dayBar}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.hub.today.prevDay} onPress={() => setDay(dayBefore(day))} style={styles.arrow}><Text style={styles.arrowText}>{t.dir === 'rtl' ? '›' : '‹'}</Text></Pressable>
        <Text style={styles.dayName}>{name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t.hub.today.nextDay} disabled={isToday} onPress={() => setDay(Math.min(today, dayAfter(day)))} style={[styles.arrow, isToday && { opacity: 0.3 }]}><Text style={styles.arrowText}>{t.dir === 'rtl' ? '‹' : '›'}</Text></Pressable>
      </View>
      {list === null ? <Loading /> : list.length ? (
        <Card>
          {list.map((e) => {
            const mins = e.end ? Math.round((e.end - e.at) / 60_000) : null;
            return (
              <Pressable key={e.id} onPress={() => open({ type: e.data.type, entry: e })} accessibilityRole="button" style={styles.entry}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.entryText} numberOfLines={2}>{describe(e)}</Text>
                  <Text style={styles.tileSub}>
                    {mins !== null && isTimed(e.data) ? `${f.digits(t.hub.dur(mins))} · ` : ''}{e.by ? t.hub.log.by(e.by) : ''}
                  </Text>
                </View>
                <Text style={styles.time}>{f.timeOfDay(new Date(e.at))}</Text>
              </Pressable>
            );
          })}
          <Text style={styles.tileSub}>{t.hub.today.editHint}</Text>
        </Card>
      ) : <Text style={styles.body}>{isToday ? t.hub.today.empty : t.hub.today.emptyDay}</Text>}
      {!isToday ? <Chip title={t.hub.today.backToToday} onPress={() => setDay(today)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: 2 },
  title: { fontSize: 30, fontWeight: '800', color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
  body: { fontSize: 16, lineHeight: 22, color: colors.muted },
  error: { color: colors.danger, fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quick: { flexGrow: 1, flexBasis: '22%', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingVertical: 14 },
  quickOn: { backgroundColor: '#4b3a8f1a', borderColor: '#4b3a8f' },
  glyph: { fontSize: 24 },
  quickLabel: { fontSize: 13, fontWeight: '700', color: colors.text },
  since: { flexGrow: 1, flexBasis: '30%', gap: 2, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 12 },
  sinceValue: { fontSize: 17, fontWeight: '800', color: colors.text },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '45%', gap: 2, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  tileLabel: { fontSize: 13, fontWeight: '600', color: colors.muted },
  tileValue: { fontSize: 24, fontWeight: '800', color: colors.text },
  tileSub: { fontSize: 12, color: colors.muted },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 16 },
  timerWhat: { fontSize: 14, fontWeight: '600', color: '#ffffffcc' },
  timerClock: { fontSize: 32, fontWeight: '800', color: '#fff' },
  stop: { backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12 },
  stopText: { fontSize: 16, fontWeight: '700', color: '#2a2540' },
  dayBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 4 },
  dayName: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.text },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 28, color: colors.text },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  entryText: { fontSize: 16, fontWeight: '600', color: colors.text },
  time: { fontSize: 14, fontWeight: '600', color: colors.muted },
});
