import { useState } from 'react';
import { Text } from 'react-native';
import { becomeBabyScreen } from '../../src/auth';
import { useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, colors, ErrorText, Field, Heading, Screen } from '../../src/ui';

/** Sets this phone up as the baby screen: a name, then it shows a code for the parents to scan. */
export default function BabyScreenSetup() {
  const t = useT();
  const { busy, error, run } = useSubmit();
  const [name, setName] = useState(t.device.babyFallback);

  return (
    <Screen>
      <Heading title={t.babySetup.title} sub={t.babySetup.intro} />
      <Field label={t.babySetup.nameLabel} help={t.babySetup.nameHelp} value={name} onChangeText={setName} maxLength={40} />
      <Text style={{ fontSize: 14, lineHeight: 20, color: colors.muted }}>{t.hub.phoneBaby.intro}</Text>
      <Text style={{ fontSize: 14, lineHeight: 20, color: colors.muted }}>{t.hub.phoneBaby.scenesNote}</Text>
      <ErrorText text={error} />
      <Button title={busy ? t.babySetup.starting : t.babySetup.start} busy={busy} disabled={!name.trim()} onPress={() => run(() => becomeBabyScreen(name.trim()))} />
    </Screen>
  );
}
