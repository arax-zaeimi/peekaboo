// The pieces of the Today screen that babies and pets share: quick buttons, "since" tiles, a running timer and the day's timeline.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';
import { isPet, isTimed, type Baby, type Entry, type EntryType } from '../../src/shared/care';
import { useEntries } from '../../src/client/lib/care-store';
import { sideName } from '../../src/client/lib/describe';
import { dayAfter, dayBefore } from '../../src/client/lib/today';
import { useFormat, useT } from './i18n';
import { useNow } from './now';
import { Card, Chip, colors, Loading } from './ui';

export function Quick({ glyph, label, onPress, active }: { glyph: string; label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.quick, active && styles.quickOn, pressed && { opacity: 0.7 }]}>
      <Text style={styles.glyph}>{glyph}</Text>
      <Text style={styles.quickLabel}>{label}</Text>
    </Pressable>
  );
}

export function Since({ label, value, detail, onPress }: { label: string; value: string; detail?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} style={styles.since}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.sinceValue}>{value}</Text>
      {detail ? <Text style={styles.tileSub} numberOfLines={1}>{detail}</Text> : null}
    </Pressable>
  );
}

export function Timer({ e, describe, onStop, onEdit }: { e: Entry; describe: (e: Entry) => string; onStop: () => void; onEdit: () => void }) {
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
export function Timeline({ baby, today, todays, describe, open }: { baby: Baby; today: number; todays: Entry[] | null; describe: (e: Entry) => string; open: (t: { type?: EntryType; entry?: Entry }) => void }) {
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
      ) : <Text style={styles.body}>{isToday ? (isPet(baby) ? t.hub.pets.log.emptyToday : t.hub.today.empty) : t.hub.today.emptyDay}</Text>}
      {!isToday ? <Chip title={t.hub.today.backToToday} onPress={() => setDay(today)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  body: { fontSize: 16, lineHeight: 22, color: colors.muted },
  quick: { flexGrow: 1, flexBasis: '22%', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingVertical: 14 },
  quickOn: { backgroundColor: '#4b3a8f1a', borderColor: '#4b3a8f' },
  glyph: { fontSize: 24 },
  quickLabel: { fontSize: 13, fontWeight: '700', color: colors.text },
  since: { flexGrow: 1, flexBasis: '30%', gap: 2, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 12 },
  sinceValue: { fontSize: 17, fontWeight: '800', color: colors.text },
  tileLabel: { fontSize: 13, fontWeight: '600', color: colors.muted },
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
