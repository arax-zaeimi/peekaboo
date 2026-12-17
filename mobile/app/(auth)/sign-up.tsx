import { useRouter } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/client/lib/api';
import { showRecoveryCode } from '../../src/auth';
import { useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, ErrorText, Field, Heading, LinkButton, PasswordField, Screen } from '../../src/ui';

export default function SignUp() {
  const t = useT();
  const a = t.hub.auth;
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const submit = () => run(async () => {
    const { recoveryCode } = await api.signup({ email: email.trim(), name: name.trim(), password });
    showRecoveryCode(recoveryCode);
    router.push('/recovery-code');
  });

  return (
    <Screen>
      <Heading title={a.signupTitle} sub={a.signupSub} />
      <Field label={a.name} value={name} onChangeText={setName} placeholder={a.namePlaceholder} autoComplete="name" maxLength={60} />
      <Field label={a.email} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
      <PasswordField label={a.password} help={a.passwordHint} value={password} onChangeText={setPassword} autoComplete="new-password" show={a.show} hide={a.hide} />
      <ErrorText text={error} />
      <Button title={busy ? a.creating : a.create} busy={busy} onPress={submit} />
      <LinkButton title={`${a.haveAccount} ${a.signIn}`} onPress={() => router.replace('/sign-in')} />
    </Screen>
  );
}
