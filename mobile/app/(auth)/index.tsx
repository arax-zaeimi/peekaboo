import { useRouter } from 'expo-router';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useT } from '../../src/i18n';
import { Button, colors, LinkButton, Screen } from '../../src/ui';

export default function Welcome() {
  const t = useT();
  const router = useRouter();
  const a = t.hub.auth;
  return (
    <Screen>
      <Image source={require('../../assets/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
      <View style={{ gap: 8 }}>
        <Text style={styles.headline} accessibilityRole="header">{a.headline}</Text>
        <Text style={styles.sub}>{a.sub}</Text>
      </View>
      <View style={{ gap: 6 }}>
        {Object.values(a.features).map((f) => <Text key={f} style={styles.feature}>•  {f}</Text>)}
      </View>
      <View style={{ gap: 12 }}>
        <Button title={a.createAccount} onPress={() => router.push('/sign-up')} />
        <Button title={a.signIn} variant="outline" onPress={() => router.push('/sign-in')} />
        <LinkButton title={t.hub.phoneBaby.link} onPress={() => router.push('/baby-screen')} />
        <LinkButton title={t.hub.carApp.link} onPress={() => router.push('/car')} />
      </View>
      <Text style={styles.privacy}>{a.privacy}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { width: 72, height: 72, borderRadius: 18 },
  headline: { fontSize: 30, fontWeight: '800', color: colors.text },
  sub: { fontSize: 16, lineHeight: 22, color: colors.muted },
  feature: { fontSize: 16, color: colors.text },
  privacy: { fontSize: 13, lineHeight: 18, color: colors.muted },
});
