import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { signOutAsking } from '../../../src/confirm';
import { useT } from '../../../src/i18n';
import { useSession } from '../../../src/session';
import { Button, colors, Heading, Row, Screen } from '../../../src/ui';

/** Settings: the account, the babies, family and security, and what the app keeps private. */
export default function More() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const { account } = session.me;
  const s = t.hub.settings;

  return (
    <Screen top>
      <Heading title={account?.name ?? t.brand} sub={account?.email} />
      <View style={styles.list}>
        <Row title={t.hub.nav.health} onPress={() => router.push('/health')} />
        <Row title={s.account} onPress={() => router.push('/account')} />
        <Row title={s.babies} onPress={() => router.push('/babies')} />
        <Row title={s.family} onPress={() => router.push('/family')} />
        <Row title={s.smart} sub={session.me.settings?.ai ? s.smartOn : undefined} onPress={() => router.push('/smart')} />
        <Row title={s.data} onPress={() => router.push('/data')} />
        <Row title={t.car.entry} sub={t.car.entryHint} onPress={() => router.push('/car')} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{s.about}</Text>
        {s.privacy.map((p) => <Text key={p} style={styles.privacy}>• {p}</Text>)}
      </View>
      <Button title={s.signOut} variant="outline" onPress={() => void signOutAsking(t)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  privacy: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
