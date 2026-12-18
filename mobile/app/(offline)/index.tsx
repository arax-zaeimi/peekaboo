import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { start } from '../../src/auth';
import { Rich, useT } from '../../src/i18n';
import { Button, colors, Screen } from '../../src/ui';

/** Signed in before, but the server can't be reached. Car mode works without it. */
export default function Offline() {
  const t = useT();
  const router = useRouter();
  return (
    <Screen>
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{t.notices.offlineTitle}</Text>
        <Text style={{ fontSize: 16, color: colors.text }}>{t.notices.offlineBody}</Text>
        <Rich text={t.notices.carHint} style={{ fontSize: 16, color: colors.muted }} />
      </View>
      <Button title={t.notices.tryAgain} onPress={() => void start()} />
      <Button title={t.car.entry} variant="outline" onPress={() => router.push('/car')} />
    </Screen>
  );
}
