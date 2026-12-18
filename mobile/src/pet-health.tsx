// Health for a pet: shots and when the next is due, repeating care, vet visits and the sitter card.
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Baby } from '../../src/shared/care';
import { dueNow, petWatch, shotStatuses, weightPoints, type ShotState } from '../../src/shared/pets';
import { useEntries, usePlans } from '../../src/client/lib/care-store';
import { describeEntry } from '../../src/client/lib/describe';
import { DAY, startOfDay } from '../../src/client/lib/today';
import { openLog } from './editing';
import { useFormat, useT } from './i18n';
import { AskBox, InsightCard } from './insights';
import { useNow } from './now';
import { PlansSection } from './pet-plans';
import { WatchCard } from './pet-today';
import { Button, Card, colors, Heading, LinkButton } from './ui';

const STATE_COLOR: Record<ShotState, string> = { overdue: '#d9534f', soon: '#d98a2b', none: colors.muted, ok: '#2e9d5b' };

export function PetHealth({ baby }: { baby: Baby }) {
  const t = useT();
  const f = useFormat();
  const router = useRouter();
  const P = t.hub.pets, H = P.health;
  const now = useNow(60_000);
  const today = startOfDay(now);
  const species = baby.pet?.species ?? 'other';
  const { entries: shots } = useEntries(baby.id, { all: ['shot'] });
  const { entries: visits } = useEntries(baby.id, { all: ['vet'] });
  const { entries: weights } = useEntries(baby.id, { all: ['weight'] });
  const { entries: recent } = useEntries(baby.id, { from: today - 6 * DAY, to: today + 2 * DAY });
  const { entries: doses } = useEntries(baby.id, { from: today - 390 * DAY, to: today + 2 * DAY, types: ['med', 'groom'] });
  const { plans } = usePlans(baby.id);

  const statuses = useMemo(() => shotStatuses(species, shots ?? [], now), [species, shots, now]);
  const flags = useMemo(() => petWatch(baby.birthDate, recent ?? [], weightPoints(weights ?? []), now), [baby.birthDate, recent, weights, now]);
  const overdue = dueNow(plans ?? [], doses ?? [], now).filter((d) => d.status === 'overdue');
  const day = (iso: string) => f.shortDate(new Date(`${iso}T12:00`));
  const guide = H.guide[species] ?? H.guide.other!;
  const vetList = (visits ?? []).slice().sort((a, b) => b.at - a.at);

  return (
    <>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={H.title} sub={baby.name} />

      {flags.length > 0 ? <WatchCard baby={baby} flags={flags} /> : null}
      {overdue.length > 0 ? <Text style={styles.late}>{overdue.map((d) => d.plan.data.name).join(', ')} · {P.plans.status.overdue}</Text> : null}

      <InsightCard baby={baby} />
      <AskBox baby={baby} />

      <View style={styles.group}>
        <View style={styles.head}>
          <Text style={styles.section}>{H.shots}</Text>
          <Pressable accessibilityRole="button" onPress={() => openLog(router, { type: 'shot' })} hitSlop={8}><Text style={styles.link}>＋ {H.addShot}</Text></Pressable>
        </View>
        <Text style={styles.sub}>{H.shotsHelp}</Text>
        {statuses.length ? (
          <View style={styles.table}>
            {statuses.map((x, i) => (
              <Pressable key={x.key} accessibilityRole="button" onPress={() => openLog(router, x.last ? { type: 'shot', entry: x.last } : { type: 'shot', preset: { type: 'shot', key: x.key } })} style={[styles.line, i > 0 && styles.divider]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{P.shots[x.key]}</Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {[x.last && H.given(f.shortDate(new Date(x.last.at))), x.dueAgain && H.dueOn(day(x.dueAgain))].filter(Boolean).join(' · ') || H.state.none}
                  </Text>
                </View>
                <Text style={[styles.pill, { color: STATE_COLOR[x.state], backgroundColor: `${STATE_COLOR[x.state]}1f` }]}>{H.state[x.state]}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Card title={H.guideTitle}>
          {guide.map((line) => (
            <View key={line} style={styles.item}>
              <View style={styles.bullet} />
              <Text style={styles.itemText}>{line}</Text>
            </View>
          ))}
          <Text style={styles.sub}>{H.guideNote}</Text>
        </Card>
      </View>

      <PlansSection baby={baby} plans={plans} doses={doses ?? []} now={now} />

      <View style={styles.group}>
        <View style={styles.head}>
          <Text style={styles.section}>{H.visits}</Text>
          <Pressable accessibilityRole="button" onPress={() => openLog(router, { type: 'vet' })} hitSlop={8}><Text style={styles.link}>＋ {H.logVisit}</Text></Pressable>
        </View>
        {vetList.length ? (
          <View style={styles.table}>
            {vetList.map((e, i) => (
              <Pressable key={e.id} accessibilityRole="button" onPress={() => openLog(router, { type: 'vet', entry: e })} style={[styles.line, i > 0 && styles.divider]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={2}>{describeEntry(e, t, f.digits)}</Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {e.data.type === 'vet' && [e.data.vet, e.data.cost !== undefined && H.cost(f.digits(e.data.cost)), e.data.followUp && H.followUp(day(e.data.followUp))].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={styles.sub}>{f.shortDate(new Date(e.at))}</Text>
              </Pressable>
            ))}
          </View>
        ) : <Text style={styles.sub}>{H.noVisits}</Text>}
      </View>

      {baby.pet?.health ? (
        <Card title={H.conditions}>
          <Text style={styles.itemText}>{baby.pet.health}</Text>
          <LinkButton title={H.editProfile} onPress={() => router.push('/babies')} />
        </Card>
      ) : null}

      <Card title={H.cardTitle}>
        <Text style={styles.sub}>{H.cardHint}</Text>
        <Button title={H.openCard} onPress={() => router.push('/pet-card')} />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  link: { fontSize: 15, fontWeight: '700', color: colors.primary },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  late: { fontSize: 15, fontWeight: '700', color: colors.danger, backgroundColor: colors.dangerBg, borderRadius: 12, padding: 12 },
  table: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  pill: { fontSize: 12, fontWeight: '700', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' },
  item: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 8, backgroundColor: '#d9534f' },
  itemText: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.text },
});
