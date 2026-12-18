import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, Text } from 'react-native';
import type { AccountInfo } from '../../../src/shared/protocol';
import { api } from '../../../src/client/lib/api';
import { resetCare } from '../../../src/client/lib/care-store';
import { forgetDevice } from '../../../src/client/lib/identity';
import type { Session } from '../../../src/client/lib/session';
import { sessionEnded } from '../../src/auth';
import { signOutAsking } from '../../src/confirm';
import { useT } from '../../src/i18n';
import { RecoveryCodeBox } from '../../src/recovery-code-box';
import { useSession } from '../../src/session';
import { useSubmit } from '../../src/use-submit';
import { Button, Card, colors, ErrorText, Field, Heading, LinkButton, Notice, PasswordField, Screen } from '../../src/ui';

export default function Account() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const a = session.me.account;
  const [code, setCode] = useState<string | null>(null);
  if (!a) return null;

  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={t.hub.settings.account} sub={a.email} />
      {code ? (
        <Card title={t.hub.auth.codeTitle}>
          <Text style={styles.body}>{t.hub.auth.codeBody}</Text>
          <RecoveryCodeBox code={code} />
          <Button title={t.common.done} onPress={() => setCode(null)} />
        </Card>
      ) : null}
      <Profile session={session} a={a} />
      <PasswordCard session={session} a={a} onCode={setCode} />
      <TwoStepCard session={session} a={a} />
      <RecoveryCard a={a} onCode={setCode} />
      <Button title={t.hub.settings.signOut} variant="outline" onPress={() => void signOutAsking(t)} />
      <DeleteAccount a={a} />
    </Screen>
  );
}

function Profile({ session, a }: { session: Session; a: AccountInfo }) {
  const t = useT();
  const { busy, error, run } = useSubmit();
  const [name, setName] = useState(a.name);
  const [saved, setSaved] = useState(false);
  const save = () => run(async () => {
    await api.updateAccount(name.trim());
    await session.refresh();
    setSaved(true);
  });
  return (
    <Card title={t.hub.settings.profile}>
      <Field label={t.hub.settings.nameLabel} value={name} onChangeText={(v) => { setName(v); setSaved(false); }} maxLength={40} />
      <ErrorText text={error} />
      <Notice text={saved ? t.hub.settings.saved : ''} />
      <Button title={t.common.save} variant="outline" busy={busy} disabled={!name.trim() || name.trim() === a.name} onPress={save} />
    </Card>
  );
}

function PasswordCard({ session, a, onCode }: { session: Session; a: AccountInfo; onCode: (code: string) => void }) {
  const t = useT();
  const { busy, error, run } = useSubmit();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const show = t.hub.auth.show;
  const hide = t.hub.auth.hide;

  const save = () => run(async () => {
    const r = await api.changePassword({ current: a.hasPassword ? current : undefined, password });
    setCurrent(''); setPassword(''); setOpen(false); setDone(true);
    if (r.recoveryCode) onCode(r.recoveryCode);
    await session.refresh();
  });

  return (
    <Card title={t.hub.settings.password}>
      <Notice text={done ? t.hub.settings.passwordChanged : ''} />
      {open ? (
        <>
          {a.hasPassword ? <PasswordField label={t.hub.settings.current} show={show} hide={hide} value={current} onChangeText={setCurrent} autoComplete="current-password" /> : null}
          <PasswordField label={t.hub.auth.newPassword} help={t.hub.auth.passwordHint} show={show} hide={hide} value={password} onChangeText={setPassword} autoComplete="new-password" />
          <ErrorText text={error} />
          <Button title={t.common.save} busy={busy} disabled={!password || (a.hasPassword && !current)} onPress={save} />
          <LinkButton title={t.common.cancel} onPress={() => setOpen(false)} />
        </>
      ) : (
        <Button title={a.hasPassword ? t.hub.settings.changePassword : t.hub.settings.setPassword} variant="outline" onPress={() => { setOpen(true); setDone(false); }} />
      )}
    </Card>
  );
}

const onlyDigits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 6);

function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  return <Field label={t.hub.auth.code} value={value} onChangeText={(v) => onChange(onlyDigits(v))} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} placeholder="123456" style={styles.code} />;
}

function TwoStepCard({ session, a }: { session: Session; a: AccountInfo }) {
  const t = useT();
  const s = t.hub.settings;
  const { busy, error, run } = useSubmit();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [code, setCode] = useState('');

  const start = () => run(async () => { setSetup(await api.twoStepStart()); setCode(''); });
  const confirmSetup = () => run(async () => { await api.twoStepConfirm(code); setSetup(null); await session.refresh(); });
  const disable = () => run(async () => { await api.twoStepDisable(code); setDisabling(false); await session.refresh(); });

  return (
    <Card title={s.twoStep}>
      <Text style={styles.body}>{a.twoStep ? s.twoStepOn : s.twoStepOff}</Text>
      {setup ? (
        <>
          <Text style={styles.body}>{s.twoStepHere}</Text>
          <Text selectable style={styles.key}>{setup.secret}</Text>
          <Button title={s.twoStepOpen} variant="outline" onPress={() => void Linking.openURL(setup.uri)} />
          <CodeField value={code} onChange={setCode} />
          <ErrorText text={error} />
          <Button title={t.hub.auth.verify} busy={busy} disabled={code.length !== 6} onPress={confirmSetup} />
          <LinkButton title={t.common.cancel} onPress={() => setSetup(null)} />
        </>
      ) : disabling ? (
        <>
          <Text style={styles.body}>{s.twoStepDisableBody}</Text>
          <CodeField value={code} onChange={setCode} />
          <ErrorText text={error} />
          <Button title={s.twoStepDisable} busy={busy} disabled={code.length !== 6} onPress={disable} />
          <LinkButton title={t.common.cancel} onPress={() => setDisabling(false)} />
        </>
      ) : a.twoStep ? (
        <Button title={s.twoStepDisable} variant="outline" onPress={() => { setDisabling(true); setCode(''); }} />
      ) : (
        <Button title={s.twoStepSetup} busy={busy} onPress={start} />
      )}
      {!setup && !disabling ? <ErrorText text={error} /> : null}
    </Card>
  );
}

function RecoveryCard({ a, onCode }: { a: AccountInfo; onCode: (code: string) => void }) {
  const t = useT();
  const s = t.hub.settings;
  const { busy, error, run } = useSubmit();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  // The server wants the password, or a two-step code, or nothing, depending on what the account has.
  const needs = a.hasPassword ? 'password' : a.twoStep ? 'code' : 'none';

  const make = () => run(async () => {
    const r = await api.newRecoveryCode(needs === 'password' ? { password } : needs === 'code' ? { code } : {});
    onCode(r.recoveryCode);
    setAsking(false); setPassword(''); setCode('');
  });

  return (
    <Card title={s.recovery}>
      <Text style={styles.body}>{s.recoveryBody}</Text>
      {asking ? (
        <>
          <Text style={styles.label}>{s.confirmWith}</Text>
          {needs === 'password' ? <PasswordField label={t.hub.auth.password} show={t.hub.auth.show} hide={t.hub.auth.hide} value={password} onChangeText={setPassword} autoComplete="current-password" /> : <CodeField value={code} onChange={setCode} />}
          <ErrorText text={error} />
          <Button title={s.recoveryNew} busy={busy} disabled={needs === 'password' ? !password : code.length !== 6} onPress={make} />
          <LinkButton title={t.common.cancel} onPress={() => setAsking(false)} />
        </>
      ) : (
        <>
          <ErrorText text={error} />
          <Button title={s.recoveryNew} variant="outline" busy={busy} onPress={() => (needs === 'none' ? make() : setAsking(true))} />
        </>
      )}
    </Card>
  );
}

function DeleteAccount({ a }: { a: AccountInfo }) {
  const t = useT();
  const s = t.hub.settings;
  const { busy, error, run } = useSubmit();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const remove = () => run(async () => {
    await api.deleteAccount({ email: email.trim().toLowerCase(), password: a.hasPassword ? password : undefined });
    await forgetDevice();
    resetCare();
    await sessionEnded();
  });

  if (!open) return <LinkButton danger title={s.deleteAccount} onPress={() => setOpen(true)} />;
  return (
    <Card title={s.deleteAccountTitle}>
      <Text style={styles.body}>{s.deleteAccountBody}</Text>
      <Field label={s.typeEmail} value={email} onChangeText={setEmail} placeholder={a.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      {a.hasPassword ? <PasswordField label={t.hub.auth.password} show={t.hub.auth.show} hide={t.hub.auth.hide} value={password} onChangeText={setPassword} autoComplete="current-password" /> : null}
      <ErrorText text={error} />
      <Button title={s.deleteAccount} busy={busy} disabled={email.trim().toLowerCase() !== a.email || (a.hasPassword && !password)} onPress={remove} />
      <LinkButton title={t.common.cancel} onPress={() => setOpen(false)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 15, lineHeight: 21, color: colors.muted },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  key: { fontFamily: 'monospace', fontSize: 16, color: colors.text, letterSpacing: 1 },
  code: { textAlign: 'center', fontSize: 26, letterSpacing: 8 },
});
