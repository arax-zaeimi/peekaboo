import { useRouter } from 'expo-router';
import { Fragment, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ageOf, isTimed, sleepNeed, summarize, totalsOf, wakeWindow, type Baby, type DaySummary, type Entry, type EntryType } from '../../../../src/shared/care';
import { selectBaby, useBabies, useCareSync, useEntries, useSaveEntry } from '../../../../src/client/lib/care-store';
import { describeEntry, sideName } from '../../../../src/client/lib/describe';
import { useHomeLayout, type Gadget } from '../../../../src/client/lib/home';
import { weekChart, WEEK_METRICS, type WeekMetric } from '../../../../src/client/lib/report';
import { nextVisit, vaccinePlan } from '../../../../src/client/lib/vaccines';
import { totalTiles } from '../../../../src/client/lib/total-tiles';
import { dayAfter, dayBefore, DAY, snapshot, startOfDay } from '../../../../src/client/lib/today';
import { ColumnChart } from '../../../src/charts';
import { InsightCard } from '../../../src/insights';
import { errorText, Rich, useFormat, useLang, useT } from '../../../src/i18n';
import { tones } from '../../../src/tones';
import { openLog } from '../../../src/editing';
import { useNow } from '../../../src/now';
import { useSession } from '../../../src/session';
import { Approvals } from '../../../src/approvals';
import { TotalGrid } from '../../../src/total-grid';
import { Card, Chip, colors, LinkButton, Loading, Screen, Segmented } from '../../../src/ui';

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
  const { entries: given } = useEntries(baby.id, { all: ['vaccine'] });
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

  const week = summarize(entries ?? [], 7, now);
  const ww = wakeWindow(age.months);
  const plan = vaccinePlan(baby, given ?? [], now);
  const visit = nextVisit(plan);
  const [layout] = useHomeLayout();

  const gadgets: Record<Gadget, ReactNode> = {
    quick: (
      <View style={styles.row}>
        <Quick glyph="🍼" label={t.hub.types.feed!} onPress={() => open({ type: 'feed' })} />
        <Quick glyph={runningSleep ? '■' : '🌙'} label={runningSleep ? t.hub.today.stop : t.hub.types.sleep!} active={!!runningSleep} onPress={() => (runningSleep ? void stop(runningSleep) : open({ type: 'sleep' }))} />
        <Quick glyph="🧷" label={t.hub.types.diaper!} onPress={() => open({ type: 'diaper' })} />
        <Quick glyph="＋" label={t.hub.today.more} onPress={() => open({})} />
      </View>
    ),
    since: (
      <View style={styles.row}>
        <Since label={t.hub.today.lastFeed} value={since(lastFeed?.at ?? null)} detail={lastFeed ? describe(lastFeed) : undefined} onPress={lastFeed ? () => open({ type: 'feed', entry: lastFeed }) : undefined} />
        <Since label={runningSleep ? t.hub.today.asleep : t.hub.today.awake} value={since(runningSleep ? runningSleep.at : awakeSince, true)} />
        <Since label={t.hub.today.lastDiaper} value={since(lastDiaper?.at ?? null)} detail={lastDiaper ? describe(lastDiaper) : undefined} onPress={lastDiaper ? () => open({ type: 'diaper', entry: lastDiaper }) : undefined} />
      </View>
    ),
    totals: (
      <View style={styles.group}>
        <Text style={styles.section}>{t.hub.today.totals}</Text>
        <TotalGrid tiles={totalTiles(totalsOf(todays), t, f.digits, { hidden: layout.hiddenTiles })} />
      </View>
    ),
    nap: !runningSleep && awakeSince && age.months < 24 ? (
      <View style={styles.hint}>
        <Rich style={styles.hintTitle} text={t.hub.today.napHint(`${f.timeOfDay(new Date(awakeSince + ww.min * 60_000))}–${f.timeOfDay(new Date(awakeSince + ww.max * 60_000))}`)} />
        <Text style={styles.tileSub}>{now > awakeSince + ww.min * 60_000 ? t.hub.today.napDue : t.hub.today.napWhy(ww.min, ww.max)}</Text>
      </View>
    ) : null,
    vaccine: visit && (visit.status === 'due' || visit.status === 'overdue' || visit.date.getTime() - now < 21 * DAY) ? (
      <Pressable accessibilityRole="button" onPress={() => router.push('/health')} style={[styles.vaccine, visit.status === 'overdue' && styles.vaccineLate]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.hintTitle}>{visit.status === 'upcoming' ? t.hub.today.vaccineDue(f.shortDate(visit.date)) : t.hub.today.vaccineOverdue}</Text>
          <Text style={styles.tileSub}>{f.digits(t.hub.health.at(visit.months))}</Text>
        </View>
        <Text style={styles.link}>{t.hub.today.vaccineOpen}</Text>
      </Pressable>
    ) : null,
    insight: <InsightCard baby={baby} compact />,
    week: <WeekCard week={week} months={age.months} />,
    timeline: <Timeline baby={baby} today={today} todays={entries === null ? null : todays} describe={describe} open={open} />,
  };

  return (
    <Screen top>
      <View style={styles.headerRow}>
        <View style={styles.header}>
          <Text style={styles.muted}>{t.hub.today.greeting(new Date(now).getHours())}</Text>
          <Text style={styles.title} accessibilityRole="header">{baby.name}</Text>
          <Text style={styles.muted}>{age.days === 0 ? t.hub.today.bornToday : t.hub.today.born(ageText)}</Text>
        </View>
        <LinkButton title={t.hub.home.button} onPress={() => router.push('/customize')} />
      </View>

      <Approvals />

      {babies.length > 1 ? (
        <View style={styles.row}>{babies.map((b) => <Chip key={b.id} title={b.name} on={b.id === baby.id} onPress={() => selectBaby(b.id)} />)}</View>
      ) : null}

      {running.map((e) => <Timer key={e.id} e={e} describe={describe} onStop={() => void stop(e)} onEdit={() => open({ type: e.data.type, entry: e })} />)}
      {failed ? <Text style={styles.error}>{failed}</Text> : null}

      {layout.order.filter((g) => !layout.hidden.includes(g)).map((g) => <Fragment key={g}>{gadgets[g]}</Fragment>)}
    </Screen>
  );
}

/** The last seven days as columns, with the sleep a baby this age usually needs shaded. */
function WeekCard({ week, months }: { week: DaySummary[]; months: number }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const [metric, setMetric] = useState<WeekMetric>('sleep');
  const need = sleepNeed(months);
  const { data, tone, title } = weekChart(week, metric, t, lang, f.digits);
  return (
    <Card title={t.hub.today.week}>
      <Segmented label={t.hub.today.week} value={metric} onChange={setMetric} options={WEEK_METRICS.map((m) => ({ value: m, label: m === 'sleep' ? t.hub.today.sleep : m === 'feeds' ? t.hub.today.feeds : m === 'pump' ? t.hub.reports.pumpShort : t.hub.today.diapers }))} />
      <ColumnChart key={metric} data={data} color={tones[tone]} title={title} band={metric === 'sleep' ? need : undefined} format={(v) => f.digits(metric === 'sleep' ? `${v}` : String(Math.round(v)))} />
      <Text style={styles.tileSub}>{metric === 'sleep' ? t.hub.today.sleepRange(need.min, need.max) : title}</Text>
    </Card>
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
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  header: { flex: 1, gap: 2 },
  group: { gap: 10 },
  hint: { gap: 2, backgroundColor: '#6a5bd014', borderWidth: 1, borderColor: '#6a5bd033', borderRadius: 16, padding: 14 },
  hintTitle: { fontSize: 16, color: colors.text },
  vaccine: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  vaccineLate: { borderColor: '#d9534f66', backgroundColor: '#d9534f14' },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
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
