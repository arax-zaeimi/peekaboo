import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Baby } from '../../src/shared/care';
import { selectBaby, useBabies } from '../../src/client/lib/care-store';
import { useT } from './i18n';
import { Chip, colors, Loading, Screen } from './ui';

/** Shows a screen for the baby the family is looking at, with a switcher when there is more than one. */
export function ForBaby({ children }: { children: (baby: Baby) => ReactNode }) {
  const t = useT();
  const { babies, baby } = useBabies();
  if (!babies) return <Loading />;
  if (!baby) return <Screen top><Text style={styles.body}>{t.hub.nav.addBaby}</Text></Screen>;
  return (
    <Screen top>
      {babies.length > 1 ? <View style={styles.row}>{babies.map((b) => <Chip key={b.id} title={b.kind === 'pet' ? `🐾 ${b.name}` : b.name} on={b.id === baby.id} onPress={() => selectBaby(b.id)} />)}</View> : null}
      {children(baby)}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  body: { fontSize: 16, lineHeight: 22, color: colors.muted },
});
