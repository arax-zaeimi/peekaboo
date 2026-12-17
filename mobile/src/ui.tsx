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

export function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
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

export function LinkButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={8} style={styles.linkButton}>
      <Text style={styles.link}>{title}</Text>
    </Pressable>
  );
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
  error: { color: colors.danger, backgroundColor: colors.dangerBg, borderRadius: 10, padding: 12, fontSize: 15 },
});
