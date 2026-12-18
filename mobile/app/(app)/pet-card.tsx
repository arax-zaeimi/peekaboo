import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { shotStatuses, weightPoints } from '../../../src/shared/pets';
import { useBabies, useEntries, usePlans } from '../../../src/client/lib/care-store';
import { sitterCard } from '../../../src/client/lib/pet-view';
import { useFormat, useLang, useT } from '../../src/i18n';
import { useNow } from '../../src/now';
import { Button, Chip, colors, Heading, LinkButton, Loading, Screen } from '../../src/ui';

/** The sitter and emergency card: one page to give a sitter, a kennel or an emergency vet. Shared only when the owner chooses. */
export default function PetCard() {
  const { baby } = useBabies();
  const t = useT();
  const lang = useLang();
  const f = useFormat();
  const router = useRouter();
  const C = t.hub.pets.card;
  const now = useNow(60_000);
  const [permission, setPermission] = useState(false);
  const { entries: shots } = useEntries(baby?.id, { all: ['shot'] });
  const { entries: weights } = useEntries(baby?.id, { all: ['weight'] });
  const { plans } = usePlans(baby?.id);

  const card = useMemo(() => baby && sitterCard({
    pet: baby, weightKg: weightPoints(weights ?? []).at(-1)?.kg, plans: plans ?? [], shots: shotStatuses(baby.pet?.species ?? 'other', shots ?? [], now), permission, now,
  }, t, lang, f.digits), [baby, weights, plans, shots, permission, now, t, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!baby || !card) return <Loading />;
  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={C.title(baby.name)} sub={C.hint} />
      <Chip title={C.permissionToggle(baby.name)} on={permission} onPress={() => setPermission(!permission)} />
      <Button title={C.share} onPress={() => void Share.share({ title: card.title, message: card.text })} />
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{card.title}</Text>
        {card.sections.length ? card.sections.map((s) => (
          <View key={s.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{s.title}</Text>
            {s.lines.map((line, i) => <Text key={i} style={styles.line}>{line}</Text>)}
          </View>
        )) : <Text style={styles.line}>{C.empty}</Text>}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 18, gap: 16 },
  cardTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  section: { gap: 4 },
  sectionTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.muted },
  line: { fontSize: 16, lineHeight: 22, color: colors.text },
});
