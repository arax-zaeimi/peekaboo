import { Redirect, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useCar } from '../../src/car-runtime';
import { Rich, useT } from '../../src/i18n';
import { colors, Heading, LinkButton, Row, Screen } from '../../src/ui';

/** Car mode: which of the two phones is this one? */
export default function CarChoose() {
  const t = useT();
  const router = useRouter();
  const { seat, parent } = useCar();
  // The app was closed and opened again while car mode kept running: back to it.
  if (seat) return <Redirect href="/car/seat" />;
  if (parent) return <Redirect href="/car/parent" />;
  return (
    <Screen top>
      <LinkButton title={t.common.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <Heading title={t.car.title} sub={t.car.intro} />
      <View style={styles.wifi}>
        <Text style={styles.wifiTitle}>{t.car.wifiTitle}</Text>
        <Rich text={t.car.wifiBody} style={styles.wifiBody} />
      </View>
      <View style={{ gap: 10 }}>
        <Row title={t.car.seat} sub={t.car.seatHint} onPress={() => router.push('/car/seat')} />
        <Row title={t.car.parent} sub={t.car.parentHint} onPress={() => router.push('/car/parent')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wifi: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: '#eef0fb', borderWidth: 1, borderColor: '#d6d9f3' },
  wifiTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  wifiBody: { fontSize: 15, lineHeight: 21, color: colors.text },
});
