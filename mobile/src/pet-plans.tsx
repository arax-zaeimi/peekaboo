// A pet's repeating care (medicine, flea and tick, grooming): what is due, marking it done, and the list of every plan.
import { useRouter } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Baby, Entry } from '../../src/shared/care';
import { planEnded, planNext, type Due, type Plan } from '../../src/shared/pets';
import { useSaveEntry } from '../../src/client/lib/care-store';
import { doneEntryFor, dueText, planLine } from '../../src/client/lib/pet-view';
import { openPlan } from './editing';
import { errorText, useFormat, useLang, useT } from './i18n';
import { Button, Card, colors } from './ui';

const KIND_GLYPH = { med: '💊', prevent: '🪲', task: '✂️' } as const;

/** Marks a plan done now: logs the dose or the task, and every screen refreshes. */
export function useMarkDone(baby: Baby) {
  const save = useSaveEntry();
  const t = useT();
  return async (plan: Plan) => {
    try { await save({ babyId: baby.id, at: Date.now(), end: null, data: doneEntryFor(plan) }); } catch (e) { Alert.alert(errorText(e, t)); }
  };
}

/** One thing due today (or soon) with a button to mark it done. */
export function DueRow({ due, now, onDone }: { due: Due; now: number; onDone: () => void }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const L = t.hub.pets.plans;
  const p = due.plan.data;
  const late = due.status === 'overdue';
  const done = due.status === 'done';
  const text = dueText(due, t, lang, f.digits, now);
  return (
    <View style={styles.due}>
      <Text style={styles.glyph}>{done ? '✅' : KIND_GLYPH[p.kind]}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, done && styles.struck]} numberOfLines={1}>{p.name}{p.dose ? ` · ${p.dose}` : ''}</Text>
        <Text style={[styles.sub, late && { color: colors.danger, fontWeight: '700' }]} numberOfLines={1}>{done ? text : `${L.status[due.status]} · ${text}`}</Text>
      </View>
      {!done ? <View style={{ minWidth: 96 }}><Button title={L.markDone} variant={late || due.status === 'due' ? 'primary' : 'outline'} onPress={onDone} /></View> : null}
    </View>
  );
}

/** Every plan of a pet, what it is and when it was last done and is next due. */
export function PlansSection({ baby, plans, doses, now }: { baby: Baby; plans: Plan[] | null; doses: Entry[]; now: number }) {
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const router = useRouter();
  const L = t.hub.pets.plans;
  const markDone = useMarkDone(baby);
  const day = (ts: number) => f.shortDate(new Date(ts));

  return (
    <View style={styles.group}>
      <View style={styles.head}>
        <Text style={styles.section}>{L.title}</Text>
        <Pressable accessibilityRole="button" onPress={() => openPlan(router)} hitSlop={8}><Text style={styles.link}>＋ {L.add}</Text></Pressable>
      </View>
      <Text style={styles.sub}>{L.intro}</Text>
      {plans && !plans.length ? (
        <Card title={L.title}>
          <Text style={styles.sub}>{L.empty}</Text>
          <Button title={L.add} onPress={() => openPlan(router)} />
        </Card>
      ) : (
        <View style={styles.table}>
          {(plans ?? []).map((p, i) => {
            const { last, next } = planNext(p, doses, now);
            const ended = planEnded(p.data, now);
            return (
              <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={L.edit} onPress={() => openPlan(router, p)} style={[styles.plan, i > 0 && styles.divider]}>
                <Text style={styles.glyph}>{KIND_GLYPH[p.data.kind]}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{p.data.name}{p.data.dose ? ` · ${p.data.dose}` : ''}</Text>
                  <Text style={styles.sub} numberOfLines={1}>{planLine(p.data, t, lang, f.digits)}</Text>
                  <Text style={styles.sub} numberOfLines={1}>{ended ? L.finished : f.digits(`${last ? L.last(day(last)) : L.never}${next ? ` · ${L.next(day(next))}` : ''}`)}</Text>
                </View>
                {!ended ? <View style={{ minWidth: 88 }}><Button title={L.markDone} variant="outline" onPress={() => void markDone(p)} /></View> : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  link: { fontSize: 15, fontWeight: '700', color: colors.primary },
  sub: { fontSize: 13, lineHeight: 18, color: colors.muted },
  table: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, overflow: 'hidden' },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  due: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  glyph: { fontSize: 24 },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  struck: { color: colors.muted, textDecorationLine: 'line-through' },
});
