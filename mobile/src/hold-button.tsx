import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const HOLD_MS = 1800;

/** A small round button grown-ups press and hold. A quick tap (a baby's) does nothing. */
export function HoldButton({ onOpen, label, hint, top }: { onOpen: () => void; label: string; hint?: string; top: number }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const down = () => {
    setHolding(true);
    timer.current = setTimeout(() => { setHolding(false); onOpen(); }, HOLD_MS);
  };
  const up = () => { clearTimeout(timer.current); setHolding(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <View style={[styles.hold, { top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPressIn={down} onPressOut={up} style={[styles.button, holding && styles.holding]}>
        <Text style={styles.glyph}>⚙</Text>
      </Pressable>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hold: { position: 'absolute', end: 12, alignItems: 'flex-end', gap: 4 },
  button: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.15)' },
  holding: { backgroundColor: 'rgba(255,255,255,0.4)' },
  glyph: { fontSize: 24, color: 'rgba(255,255,255,0.8)' },
  hint: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.8)', backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
});
