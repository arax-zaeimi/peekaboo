import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { api } from '../../../src/client/lib/api';
import { nextStep } from '../../src/auth';
import { useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, ErrorText, Field, Heading, LinkButton, Screen } from '../../src/ui';

export default function TwoStep() {
  const t = useT();
  const a = t.hub.auth;
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [code, setCode] = useState('');

  const submit = () => run(async () => {
    await api.twoStep(code);
    if ((await nextStep(t)) === 'baby') router.push('/baby');
  });

  return (
    <Screen>
      <Heading title={a.twoStepTitle} sub={a.twoStepBody} />
      <Field
        label={a.code} value={code} onChangeText={(v) => setCode(v.replace(/[^0-9]/g, '').slice(0, 6))}
        keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} placeholder="123456" autoFocus style={styles.code}
      />
      <ErrorText text={error} />
      <Button title={a.verify} busy={busy} onPress={submit} />
      <LinkButton title={a.lostPhone} onPress={() => router.push('/recover')} />
    </Screen>
  );
}

const styles = StyleSheet.create({ code: { textAlign: 'center', fontSize: 26, letterSpacing: 8 } });
