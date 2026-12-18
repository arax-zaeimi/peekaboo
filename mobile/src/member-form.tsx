// The profile form for a baby or a pet: used for the first one, for adding another, and for editing.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BabyProfile, Kind } from '../../src/shared/care';
import { BabyForm } from './baby-form';
import { useT } from './i18n';
import { PetForm } from './pet-form';
import { colors, Heading, LinkButton } from './ui';

/**
 * Starts with a choice between a baby and a pet (unless `initial` is given: a profile never changes kind),
 * then shows that kind's form. With `headings`, it also writes its own title, for the first screens.
 */
export function MemberForm({ initial, submitLabel, onSubmit, headings }: { initial?: BabyProfile; submitLabel: string; onSubmit: (p: BabyProfile) => Promise<void>; headings?: boolean }) {
  const t = useT();
  const K = t.hub.pets.kind;
  const [kind, setKind] = useState<Kind | null>(initial ? initial.kind ?? 'baby' : null);

  if (kind === null) {
    return (
      <>
        {headings ? <Heading title={K.title} sub={t.hub.pets.form.chooseSub} /> : <Text style={styles.question}>{K.title}</Text>}
        {([['baby', '👶', K.baby, K.babyHint], ['pet', '🐾', K.pet, K.petHint]] as const).map(([k, glyph, title, hint]) => (
          <Pressable key={k} onPress={() => setKind(k)} accessibilityRole="button" style={({ pressed }) => [styles.choice, pressed && { opacity: 0.7 }]}>
            <Text style={styles.glyph}>{glyph}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.choiceTitle}>{title}</Text>
              <Text style={styles.choiceHint}>{hint}</Text>
            </View>
          </Pressable>
        ))}
      </>
    );
  }
  return (
    <>
      {headings ? (kind === 'pet'
        ? <Heading title={t.hub.pets.form.firstTitle} sub={t.hub.pets.form.firstSub} />
        : <Heading title={t.hub.auth.babyTitle} sub={t.hub.auth.babySub} />) : null}
      {kind === 'pet' ? <PetForm initial={initial} submitLabel={submitLabel} onSubmit={onSubmit} /> : <BabyForm initial={initial} submitLabel={submitLabel} onSubmit={onSubmit} />}
      {!initial ? <LinkButton title={`‹ ${t.common.back}`} onPress={() => setKind(null)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  question: { fontSize: 20, fontWeight: '800', color: colors.text },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16 },
  glyph: { fontSize: 32 },
  choiceTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  choiceHint: { fontSize: 14, color: colors.muted, marginTop: 2 },
});
