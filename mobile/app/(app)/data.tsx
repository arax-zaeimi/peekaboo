import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { resetCare } from '../../../src/client/lib/care-store';
import { forgetDevice } from '../../../src/client/lib/identity';
import { api } from '../../../src/client/lib/api';
import { platform } from '../../../src/client/lib/platform';
import { sessionEnded } from '../../src/auth';
import { confirm } from '../../src/confirm';
import { useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, Card, colors, ErrorText, Heading, LinkButton, Screen } from '../../src/ui';

/** Your data: a file with everything the family keeps, and deleting it all. */
export default function Data() {
  const t = useT();
  const router = useRouter();
  const s = t.hub.settings;
  const exporting = useSubmit();
  const deleting = useSubmit();

  const exportData = () => exporting.run(async () => {
    const { url, headers } = platform().server;
    const r = await fetch(`${url}/api/export`, { headers: headers() });
    if (!r.ok) throw new Error(t.errors.generic);
    const file = new File(Paths.cache, 'peekaboo-data.json');
    file.create({ overwrite: true });
    file.write(await r.text());
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: s.export });
  });

  const deleteAll = async () => {
    const ok = await confirm({ title: s.deleteFamilyTitle, body: s.deleteFamilyBody, action: s.deleteFamilyAction, cancel: t.common.cancel, destructive: true });
    if (!ok) return;
    await deleting.run(async () => {
      await api.deleteFamily();
      await forgetDevice();
      resetCare();
      await sessionEnded();
    });
  };

  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={s.data} />
      <Card title={s.export}>
        <Text style={styles.body}>{s.exportBody}</Text>
        <ErrorText text={exporting.error} />
        <Button title={s.export} variant="outline" busy={exporting.busy} onPress={exportData} />
      </Card>
      <Card title={s.deleteFamily}>
        <Text style={styles.body}>{s.deleteFamilyBody}</Text>
        <ErrorText text={deleting.error} />
        <Button title={s.deleteFamily} variant="outline" busy={deleting.busy} onPress={() => void deleteAll()} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 15, lineHeight: 21, color: colors.muted },
});
