import { useRouter } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/client/lib/api';
import { showRecoveryCode } from '../../src/auth';
import { useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, ErrorText, Field, Heading, PasswordField, Screen } from '../../src/ui';

export default function Recover() {
  const t = useT();
  const a = t.hub.auth;
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  const submit = () => run(async () => {
    const r = await api.recover({ email: email.trim(), recoveryCode: code.trim(), password });
    showRecoveryCode(r.recoveryCode);
    router.push('/recovery-code');
  });

  return (
    <Screen>
      <Heading title={a.recoverTitle} sub={a.recoverBody} />
      <Field label={a.email} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
      <Field label={a.recoveryCode} value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" autoCapitalize="characters" autoCorrect={false} maxLength={40} />
      <PasswordField label={a.newPassword} help={a.passwordHint} value={password} onChangeText={setPassword} autoComplete="new-password" show={a.show} hide={a.hide} />
      <ErrorText text={error} />
      <Button title={a.reset} busy={busy} onPress={submit} />
    </Screen>
  );
}
