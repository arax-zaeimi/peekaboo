// Smart insights: off until a parent turns them on, with a plain-language note on what is sent.
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { ageOf, isPet, type Baby, type Insight } from '../../src/shared/care';
import type { ServerFeatures } from '../../src/shared/protocol';
import { api } from '../../src/client/lib/api';
import { useBabies } from '../../src/client/lib/care-store';
import type { Session } from '../../src/client/lib/session';
import { errorText, useLang, useT } from './i18n';
import { useSession } from './session';
import { Button, Card, colors, ErrorText } from './ui';

const NONE: ServerFeatures = { google: false, ai: false, aiProvider: null, push: false };
let known: ServerFeatures | null = null;

/** The words for a baby, or for a pet: a pet's own text replaces what differs. */
function useInsightText(baby?: Baby) {
  const t = useT();
  return baby && isPet(baby) ? { ...t.hub.insights, ...t.hub.pets.insights } : t.hub.insights;
}

/** What this server can do (whether smart insights are set up on it). Asked once. */
export function useFeatures(): ServerFeatures {
  const [features, setFeatures] = useState(known ?? NONE);
  useEffect(() => {
    if (known) return;
    void api.features().then((f) => { known = f; setFeatures(f); }).catch(() => {});
  }, []);
  return features;
}

/** Asks a parent to turn insights on, saying exactly what would be shared. */
export function InsightOffer({ session, features, baby }: { session: Session; features: ServerFeatures; baby?: Baby }) {
  const t = useT();
  const I = useInsightText(baby);
  const { babies } = useBabies();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const settings = session.me.settings;
  if (!settings) return null;
  if (!features.ai) return <Text style={styles.sub}>{I.notSetUp}</Text>;
  const turnOn = async () => {
    setBusy(true);
    setError('');
    try { await api.saveSettings({ ...settings, ai: true }); await session.refresh(); } catch (e) { setError(errorText(e, t)); }
    setBusy(false);
  };
  return (
    <View style={styles.gap}>
      {I.consent.map((c) => <Text key={c} style={styles.sub}>• {c}</Text>)}
      {!baby && babies?.some(isPet) ? <Text style={styles.sub}>• {t.hub.pets.insights.consentPets}</Text> : null}
      <ErrorText text={error} />
      <Button title={I.turnOn} busy={busy} onPress={() => void turnOn()} />
    </View>
  );
}

/** Today's insights for a baby. The server keeps one per day, so opening this again costs nothing. */
export function InsightCard({ baby, compact }: { baby: Baby; compact?: boolean }) {
  const t = useT();
  const I = useInsightText(baby);
  const lang = useLang();
  const session = useSession();
  const features = useFeatures();
  const on = !!session.me.settings?.ai && features.ai;
  const [insight, setInsight] = useState<Insight | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async (refresh = false) => {
    setBusy(true);
    setError('');
    try { setInsight((await api.makeInsight(baby.id, lang, refresh)).insight); } catch (e) { setError(errorText(e, t)); }
    setBusy(false);
  };
  useEffect(() => { setInsight(null); if (on) void load(); }, [baby.id, lang, on]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!features.ai && compact) return null;
  if (!on) {
    if (compact) return null;
    return (
      <Card title={I.title}>
        <Text style={styles.body}>{I.offBody}</Text>
        <InsightOffer session={session} features={features} baby={baby} />
      </Card>
    );
  }

  const groups = insight ? ([['now', insight.now], ['next', insight.next], ['patterns', insight.patterns], ['watch', insight.watch]] as const)
    .filter(([, items]) => items.length && !(compact && items === insight.watch)) : [];

  return (
    <Card title={I.title}>
      <Text style={styles.sub}>{I.sub(t.age(ageOf(baby.birthDate).months))}</Text>
      {busy && !insight ? <Text style={styles.sub}>{I.thinking}</Text> : null}
      <ErrorText text={error} />
      {error && !insight ? <Button title={I.get} variant="outline" onPress={() => void load()} /> : null}
      {(compact ? groups.slice(0, 2) : groups).map(([k, items]) => (
        <View key={k} style={[styles.group, k === 'watch' && styles.watch]}>
          <Text style={[styles.groupTitle, k === 'watch' && { color: '#d9534f' }]}>{I[k]}</Text>
          {(compact ? items.slice(0, 2) : items).map((x, i) => (
            <View key={i} style={styles.item}>
              <View style={styles.bullet} />
              <Text style={styles.itemText}>{x}</Text>
            </View>
          ))}
        </View>
      ))}
      {insight && !compact ? (
        <>
          <Text style={styles.sub}>{I.disclaimer} · {I.by(insight.provider)}</Text>
          <Button title={I.refresh} variant="outline" busy={busy} onPress={() => void load(true)} />
        </>
      ) : null}
    </Card>
  );
}

export function AskBox({ baby }: { baby: Baby }) {
  const t = useT();
  const I = useInsightText(baby);
  const lang = useLang();
  const session = useSession();
  const features = useFeatures();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<{ q: string; answer: string; urgent: boolean } | null>(null);
  if (!session.me.settings?.ai || !features.ai) return null;
  const submit = async () => {
    if (q.trim().length < 3) return;
    setBusy(true);
    setError('');
    try { const r = await api.ask(baby.id, lang, q.trim()); setAnswer({ q: q.trim(), ...r }); setQ(''); } catch (e) { setError(errorText(e, t)); }
    setBusy(false);
  };
  return (
    <Card title={I.ask}>
      <TextInput value={q} onChangeText={setQ} maxLength={500} multiline placeholder={I.askPlaceholder} placeholderTextColor={colors.muted} accessibilityLabel={I.ask} style={styles.input} />
      <Button title={I.askButton} busy={busy} disabled={q.trim().length < 3} onPress={() => void submit()} />
      <Text style={styles.sub}>{I.askNote}</Text>
      <ErrorText text={error} />
      {answer ? (
        <View style={styles.gap}>
          <Text style={[styles.sub, { fontWeight: '600' }]}>“{answer.q}”</Text>
          {answer.urgent ? <Text style={styles.urgent}>{I.urgent}</Text> : null}
          <Text style={styles.body}>{answer.answer}</Text>
          <Text style={styles.sub}>{I.disclaimer}</Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  sub: { fontSize: 13, lineHeight: 19, color: colors.muted },
  body: { fontSize: 15, lineHeight: 22, color: colors.text },
  group: { gap: 6 },
  watch: { backgroundColor: '#d9534f14', borderRadius: 12, padding: 10 },
  groupTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.muted },
  item: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 8, backgroundColor: '#6a5bd0' },
  itemText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
  input: { minHeight: 52, maxHeight: 140, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.text, textAlignVertical: 'top' },
  urgent: { fontSize: 14, fontWeight: '700', color: colors.danger, backgroundColor: colors.dangerBg, borderRadius: 12, padding: 10 },
});
