import { useRouter } from 'expo-router';
import { useState } from 'react';
import { api } from '../../../src/client/lib/api';
import { nextStep } from '../../src/auth';
import { useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, ErrorText, Field, Heading, LinkButton, PasswordField, Screen } from '../../src/ui';

export default function SignIn() {
  const t = useT();
  const a = t.hub.auth;
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const submit = () => run(async () => {
    await api.login({ email: email.trim(), password });
    const step = await nextStep(t);
    if (step === 'two-step') router.push('/two-step');
    else if (step === 'baby') router.push('/baby');
  });

  return (
    <Screen>
      <Heading title={a.signinTitle} sub={a.signinSub} />
      <Field label={a.email} value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
      <PasswordField label={a.password} value={password} onChangeText={setPassword} autoComplete="current-password" show={a.show} hide={a.hide} />
      <ErrorText text={error} />
      <Button title={busy ? a.signingIn : a.signIn} busy={busy} onPress={submit} />
      <LinkButton title={a.forgot} onPress={() => router.push('/recover')} />
      <LinkButton title={`${a.noAccount} ${a.createAccount}`} onPress={() => router.replace('/sign-up')} />
    </Screen>
  );
}
