import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { signOut } from '../../src/auth';
import { Rich, useT } from '../../src/i18n';
import { useSession } from '../../src/session';
import { Button, colors, Heading, Screen } from '../../src/ui';

/** For now: the family's devices and a way to connect a baby screen. The real screens come next. */
export default function Home() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const { account, device } = session.me;
  const babies = session.devices.filter((d) => d.role === 'baby');
  const parents = session.devices.filter((d) => d.role === 'parent');

  const row = (d: (typeof babies)[number]) => {
    const body = (
      <>
        <View style={[styles.dot, session.online.has(d.id) && styles.on]} />
        <Text style={styles.name}>{d.name}{d.id === device.id ? ` (${t.common.thisDevice})` : ''}</Text>
        <Text style={styles.meta}>{!d.approved ? t.home.waitingApproval : !d.trusted ? t.settings.notVerified : d.role === 'baby' ? t.home.watch : session.online.has(d.id) ? t.settings.online : ''}</Text>
      </>
    );
    // A baby screen this phone trusts can be watched.
    return d.role === 'baby' && d.trusted
      ? <Pressable key={d.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/watch', params: { id: d.id } })} style={styles.row}>{body}</Pressable>
      : <View key={d.id} style={styles.row}>{body}</View>;
  };

  return (
    <Screen>
      <Heading title={account?.name ?? t.brand} sub={account?.email} />

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t.home.babyScreens}</Text>
        {babies.length ? babies.map(row) : <Rich style={styles.body} text={t.home.connectBody} />}
        <Button title={t.home.scanIt} variant={babies.length ? 'outline' : 'primary'} onPress={() => router.push('/connect')} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t.home.family}</Text>
        {parents.map(row)}
      </View>

      <Button title={t.hub.settings.signOut} variant="outline" onPress={() => void signOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  body: { fontSize: 16, lineHeight: 22, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.border },
  on: { backgroundColor: '#2e9d5b' },
  name: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
});
