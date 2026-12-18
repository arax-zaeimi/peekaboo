import { StyleSheet, Text, View } from 'react-native';
import { colors } from './ui';

/** A level from 0 to 100, with a mark where an alert starts. */
export function Meter({ label, value, mark, color, shown }: { label: string; value?: number; mark: number; color: string; shown: string }) {
  return (
    <View style={styles.meter} accessible accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: value ?? 0 }}>
      <View style={styles.head}><Text style={styles.label}>{label}</Text><Text style={styles.label}>{shown}</Text></View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${value ?? 0}%`, backgroundColor: color }]} />
        <View style={[styles.mark, { start: `${mark}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  meter: { gap: 6 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  label: { fontSize: 15, fontWeight: '700', color: colors.text },
  track: { height: 10, borderRadius: 5, backgroundColor: '#ececf2', overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, start: 0, borderRadius: 5 },
  mark: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#1d1b2a99' },
});
