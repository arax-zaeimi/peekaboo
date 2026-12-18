import { StyleSheet, Text, View } from 'react-native';
import { colors } from './ui';

/** The totals tiles: what was fed, pumped, slept and changed (or, for a pet, eaten, walked and so on). */
export function TotalGrid({ tiles }: { tiles: { key: string; label: string; value: string; sub?: string }[] }) {
  return (
    <View style={styles.tiles}>
      {tiles.map((x) => (
        <View key={x.key} style={styles.tile}>
          <Text style={styles.label}>{x.label}</Text>
          <Text style={styles.value}>{x.value}</Text>
          {x.sub ? <Text style={styles.sub}>{x.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '45%', gap: 2, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  value: { fontSize: 24, fontWeight: '800', color: colors.text },
  sub: { fontSize: 12, color: colors.muted },
});
