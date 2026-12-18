// A few plain building blocks for the screens. Colours follow the web app.
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export const colors = {
  background: '#fbfaf6',
  card: '#ffffff',
  text: '#1d1b2a',
  muted: '#6b6a78',
  primary: '#5a4fd1',
  onPrimary: '#ffffff',
  border: '#e3e2ea',
  danger: '#c93434',
  dangerBg: '#fdecec',
};

/** `top` starts the content at the top (lists, forms); otherwise short screens sit in the middle. */
export function Screen({ children, top }: { children: ReactNode; top?: boolean }) {
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView contentContainerStyle={[styles.content, top && styles.contentTop]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Heading({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={styles.heading}>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

export function Field({ label, help, ...input }: { label: string; help?: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput {...input} accessibilityLabel={label} placeholderTextColor={colors.muted} style={styles.input} />
      {help ? <Text style={styles.help}>{help}</Text> : null}
    </View>
  );
}

export function PasswordField({ show, hide, ...field }: { label: string; help?: string; show: string; hide: string } & TextInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <Field {...field} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} />
      <Pressable onPress={() => setVisible((v) => !v)} accessibilityRole="button" hitSlop={8} style={styles.toggle}>
        <Text style={styles.link}>{visible ? hide : show}</Text>
      </Pressable>
    </View>
  );
}

export function Button({ title, onPress, busy, disabled, variant = 'primary' }: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean; variant?: 'primary' | 'outline' }) {
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: busy || disabled }}
      style={({ pressed }) => [styles.button, primary ? styles.buttonPrimary : styles.buttonOutline, (pressed || busy || disabled) && styles.pressed]}
    >
      {busy ? <ActivityIndicator color={primary ? colors.onPrimary : colors.primary} /> : <Text style={[styles.buttonText, !primary && { color: colors.text }]}>{title}</Text>}
    </Pressable>
  );
}

export function LinkButton({ title, onPress, danger }: { title: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={8} style={styles.linkButton}>
      <Text style={[styles.link, danger && { color: colors.danger }]}>{title}</Text>
    </Pressable>
  );
}

/** A small choice button that is either on or off (a mode, a sound...). */
export function Chip({ title, on, onPress, disabled }: { title: string; on?: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: !!on, disabled }}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, (pressed || disabled) && styles.pressed]}
    >
      <Text style={[styles.chipText, on && { color: colors.onPrimary }]}>{title}</Text>
    </Pressable>
  );
}

/** A number changed with − and + buttons (phones have no slider built in, and big buttons are easier to hit). */
export function Stepper({ value, shown, min, max, step, onChange, label, disabled }: {
  value: number; shown: string; min: number; max: number; step: number; onChange: (v: number) => void; label: string; disabled?: boolean;
}) {
  const set = (v: number) => onChange(Math.round(Math.min(max, Math.max(min, v)) * 100) / 100);
  return (
    <View style={styles.stepper} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: shown }}>
      <Pressable accessibilityRole="button" accessibilityLabel="−" disabled={disabled || value <= min} onPress={() => set(value - step)} style={({ pressed }) => [styles.stepButton, (pressed || disabled || value <= min) && styles.pressed]}>
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{shown}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="+" disabled={disabled || value >= max} onPress={() => set(value + step)} style={({ pressed }) => [styles.stepButton, (pressed || disabled || value >= max) && styles.pressed]}>
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

/** A white box that groups a few related controls. */
export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.cardTitle} accessibilityRole="header">{title}</Text> : null}
      {children}
    </View>
  );
}

/** A tappable line in a list: a title, a smaller line under it, and an arrow. */
export function Row({ title, sub, onPress }: { title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {sub ? <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

/** A choice of a few values, shown side by side. */
export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <View style={styles.segmented} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: o.value === value }} style={[styles.segment, o.value === value && styles.segmentOn]}>
          <Text style={[styles.segmentText, o.value === value && { color: colors.onPrimary }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A short confirmation that something was saved. */
export function Notice({ text }: { text: string }) {
  return text ? <Text style={styles.notice} accessibilityRole="alert">{text}</Text> : null;
}

export function ErrorText({ text }: { text: string }) {
  return text ? <Text style={styles.error} accessibilityRole="alert">{text}</Text> : null;
}

export function Loading() {
  return <View style={[styles.screen, styles.center]}><ActivityIndicator size="large" color={colors.primary} /></View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, padding: 24, gap: 20, justifyContent: 'center' },
  contentTop: { justifyContent: 'flex-start' },
  heading: { gap: 8 },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  sub: { fontSize: 16, lineHeight: 22, color: colors.muted },
  field: { gap: 6 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  input: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: colors.text },
  help: { fontSize: 13, color: colors.muted },
  toggle: { position: 'absolute', top: 0, end: 0 },
  link: { fontSize: 15, fontWeight: '600', color: colors.primary },
  linkButton: { alignSelf: 'flex-start', paddingVertical: 4 },
  button: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonOutline: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  buttonText: { fontSize: 17, fontWeight: '700', color: colors.onPrimary },
  pressed: { opacity: 0.7 },
  chip: { minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, fontWeight: '700', color: colors.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 22, fontWeight: '700', color: colors.text },
  stepValue: { minWidth: 56, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 16, minHeight: 60 },
  rowText: { flex: 1, paddingVertical: 12 },
  rowTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  rowSub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  arrow: { fontSize: 26, color: colors.muted },
  segmented: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  segment: { flexGrow: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  segmentText: { fontSize: 15, fontWeight: '600', color: colors.text },
  notice: { fontSize: 15, fontWeight: '600', color: '#1f7a45' },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12 },
  cardTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  error: { color: colors.danger, backgroundColor: colors.dangerBg, borderRadius: 10, padding: 12, fontSize: 15 },
});
