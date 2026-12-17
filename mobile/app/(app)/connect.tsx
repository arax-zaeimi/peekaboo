import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { formatCode, normalizeCode } from '../../../src/shared/crypto';
import { openInvite, type OpenedInvite } from '../../../src/client/lib/identity';
import { adoptBabyScreen, routePairing } from '../../../src/client/lib/pairing';
import { SERVER_HOST } from '../../src/config';
import { errorText, Rich, useT } from '../../src/i18n';
import { useSession } from '../../src/session';
import { Scanner } from '../../src/scanner';
import { Button, colors, ErrorText, Field, Heading, Loading, Screen } from '../../src/ui';

type Step =
  | { k: 'scan'; error?: string }
  | { k: 'checking' }
  | { k: 'adopt'; inv: OpenedInvite }
  | { k: 'adopting'; inv: OpenedInvite }
  | { k: 'adopted'; name: string }
  | { k: 'same' }
  | { k: 'other' };

/** A signed-in parent connects a baby screen: scan its code, or type it. */
export default function Connect() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const [step, setStep] = useState<Step>({ k: 'scan' });
  const [typed, setTyped] = useState('');
  const failed = useRef(new Set<string>());
  const busy = useRef(false);
  const c = t.connect;

  const check = async (raw: string) => {
    const code = normalizeCode(raw);
    if (!code) { setStep({ k: 'scan', error: c.badCode }); return; }
    if (busy.current || failed.current.has(code)) return;
    busy.current = true;
    setStep({ k: 'checking' });
    try {
      const inv = await openInvite(code);
      const what = await routePairing(inv, session.me, session);
      // Joining another family as a parent is for the web app for now; the code is safe to leave alone.
      setStep(what === 'same' ? { k: 'same' } : what === 'adopt' ? { k: 'adopt', inv } : { k: 'other' });
    } catch (e) {
      failed.current.add(code);
      setStep({ k: 'scan', error: errorText(e, t) });
    } finally {
      busy.current = false;
    }
  };

  const adopt = async (inv: OpenedInvite) => {
    setStep({ k: 'adopting', inv });
    try {
      const name = await adoptBabyScreen(inv, session);
      setStep(name ? { k: 'adopted', name } : { k: 'scan', error: c.adoptTimeout });
    } catch (e) {
      setStep({ k: 'scan', error: errorText(e, t) });
    }
  };

  const done = () => router.back();

  switch (step.k) {
    case 'checking':
      return <Loading />;
    case 'adopt':
      return (
        <Screen>
          <Heading title={c.adoptTitle(step.inv.info.inviterName)} sub={c.adoptBody} />
          <Button title={c.adoptButton} onPress={() => void adopt(step.inv)} />
          <Button title={t.common.cancel} variant="outline" onPress={done} />
          <Text style={styles.code}>{c.codeLine(formatCode(step.inv.code))}</Text>
        </Screen>
      );
    case 'adopting':
      return (
        <Screen>
          <Heading title={c.adding(step.inv.info.inviterName)} sub={c.keepOpen} />
          <ActivityIndicator size="large" color={colors.primary} />
        </Screen>
      );
    case 'adopted':
      return (
        <Screen>
          <Heading title={c.adopted(step.name)} />
          <Button title={t.common.done} onPress={done} />
        </Screen>
      );
    case 'same':
      return (
        <Screen>
          <Heading title={c.sameTitle} sub={c.sameBody} />
          <Button title={t.common.done} onPress={done} />
        </Screen>
      );
    case 'other':
      return (
        <Screen>
          <Heading title={c.otherTitle} sub={c.otherParent} />
          <Button title={t.common.done} onPress={done} />
        </Screen>
      );
    case 'scan':
      return (
        <Screen>
          <Heading title={c.scanNewTitle} />
          <View style={styles.steps}>
            <Rich style={styles.step} text={`1. ${c.step1(SERVER_HOST, true)}`} />
            <Rich style={styles.step} text={`2. ${c.step2}`} />
            <Text style={styles.step}>{`3. ${c.step3}`}</Text>
          </View>
          <Scanner onCode={(code) => void check(code)} ignore={failed.current} />
          <ErrorText text={step.error ?? ''} />
          <Field
            label={c.codeLabel} value={typed} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect={false} autoComplete="off"
            onChangeText={(v) => { const r = v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12); setTyped(r.match(/.{1,4}/g)?.join('-') ?? ''); }}
            onSubmitEditing={() => void check(typed)}
          />
          <Button title={t.common.continue} onPress={() => void check(typed)} disabled={!normalizeCode(typed)} />
          <Button title={t.common.back} variant="outline" onPress={done} />
        </Screen>
      );
  }
}

const styles = StyleSheet.create({
  steps: { gap: 6 },
  step: { fontSize: 15, lineHeight: 21, color: colors.muted },
  code: { textAlign: 'center', color: colors.muted },
});
