import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { nextStep, showRecoveryCode, useAuth } from '../../src/auth';
import { useT } from '../../src/i18n';
import { RecoveryCodeBox } from '../../src/recovery-code-box';
import { useSubmit } from '../../src/use-submit';
import { Button, colors, ErrorText, Heading, Screen } from '../../src/ui';

/** Shows a new recovery code once. The person must say they saved it before going on. */
export default function RecoveryCode() {
  const t = useT();
  const a = t.hub.auth;
  const router = useRouter();
  const { recoveryCode } = useAuth();
  const { busy, error, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  if (!recoveryCode) return null;

  const next = () => run(async () => {
    const step = await nextStep(t);
    showRecoveryCode(null);
    if (step === 'two-step') router.replace('/two-step');
    else if (step === 'baby') router.replace('/baby');
  });

  return (
    <Screen>
      <Heading title={a.codeTitle} sub={a.codeBody} />
      <RecoveryCodeBox code={recoveryCode} />
      <Pressable onPress={() => setSaved((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: saved }} style={styles.check}>
        <View style={[styles.checkbox, saved && styles.checked]}>{saved ? <Text style={styles.tick}>✓</Text> : null}</View>
        <Text style={styles.checkLabel}>{a.savedIt}</Text>
      </Pressable>
      <ErrorText text={error} />
      <Button title={t.common.continue} busy={busy} disabled={!saved} onPress={next} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  checkbox: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.primary },
  tick: { color: colors.onPrimary, fontWeight: '800' },
  checkLabel: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
});
