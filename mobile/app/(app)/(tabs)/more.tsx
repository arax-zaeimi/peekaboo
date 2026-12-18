import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { signOutAsking } from '../../../src/confirm';
import { useT } from '../../../src/i18n';
import { useSession } from '../../../src/session';
import { Button, colors, Heading, Row, Screen } from '../../../src/ui';

/** Settings: the account and the babies, the family's devices, and what the app keeps private. */
export default function More() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const { account, device } = session.me;
  const parents = session.devices.filter((d) => d.role === 'parent');
  const s = t.hub.settings;

  return (
    <Screen top>
      <Heading title={account?.name ?? t.brand} sub={account?.email} />
      <View style={styles.list}>
        <Row title={s.account} onPress={() => router.push('/account')} />
        <Row title={s.babies} onPress={() => router.push('/babies')} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t.home.family}</Text>
        {parents.map((d) => (
          <View key={d.id} style={styles.row}>
            <View style={[styles.dot, session.online.has(d.id) && styles.on]} />
            <Text style={styles.name}>{d.name}{d.id === device.id ? ` (${t.common.thisDevice})` : ''}</Text>
            <Text style={styles.meta}>{!d.approved ? t.home.waitingApproval : !d.trusted ? t.settings.notVerified : session.online.has(d.id) ? t.settings.online : ''}</Text>
          </View>
        ))}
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.border },
  on: { backgroundColor: '#2e9d5b' },
  name: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  privacy: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
