import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isPet } from '../../../../src/shared/care';
import { unconfirmed } from '../../../../src/client/lib/approvals';
import { useBabies } from '../../../../src/client/lib/care-store';
import { Approvals } from '../../../src/approvals';
import { Rich, useT } from '../../../src/i18n';
import { useSession } from '../../../src/session';
import { Button, colors, Heading, Screen } from '../../../src/ui';

/** The baby screens: which are online, watching one, connecting another. */
export default function Monitor() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const babies = session.devices.filter((d) => d.role === 'baby');
  const { babies: members } = useBabies();

  return (
    <Screen top>
      <Heading title={t.hub.nav.monitor} />
      <Approvals />
      {unconfirmed(session) ? (
        <View style={styles.warn}>
          <Text style={styles.warnTitle}>{t.hub.monitor.untrustedTitle}</Text>
          <Text style={styles.body}>{t.hub.monitor.untrustedBody}</Text>
          <Button title={t.hub.monitor.scan} onPress={() => router.push('/connect')} />
        </View>
      ) : null}
      {members?.some(isPet) ? (
        <View style={styles.tip}>
          <Text style={styles.warnTitle}>{t.hub.pets.cam.title}</Text>
          <Text style={styles.body}>{t.hub.pets.cam.body}</Text>
        </View>
      ) : null}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t.home.babyScreens}</Text>
        {babies.length ? babies.map((d) => {
          const body = (
            <>
              <View style={[styles.dot, session.online.has(d.id) && styles.on]} />
              <Text style={styles.name}>{d.name}</Text>
              <Text style={styles.meta}>{!d.approved ? t.home.waitingApproval : !d.trusted ? t.settings.notVerified : t.home.watch}</Text>
            </>
          );
          // A baby screen this phone trusts can be watched.
          return d.trusted
            ? <Pressable key={d.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/watch', params: { id: d.id } })} style={styles.row}>{body}</Pressable>
            : <View key={d.id} style={styles.row}>{body}</View>;
        }) : <Rich style={styles.body} text={t.home.connectBody} />}
        <Button title={t.home.scanIt} variant={babies.length ? 'outline' : 'primary'} onPress={() => router.push('/connect')} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t.invite.title}</Text>
        <Text style={styles.body}>{t.home.together}</Text>
        <Button title={t.invite.heading} variant="outline" onPress={() => router.push('/invite')} />
      </View>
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
  warn: { gap: 8, backgroundColor: '#fff6e5', borderWidth: 1, borderColor: '#e0a33a88', borderRadius: 16, padding: 14 },
  tip: { gap: 6, backgroundColor: '#6a5bd014', borderWidth: 1, borderColor: '#6a5bd033', borderRadius: 16, padding: 14 },
  warnTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
});
