import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useCar } from '../src/car-runtime';
import { ParentView } from '../src/car-parent-view';
import { SeatView } from '../src/car-seat-view';
import { Rich, useT } from '../src/i18n';
import { colors, Heading, LinkButton, Row, Screen } from '../src/ui';

/**
 * Car mode: which of the two phones is this one, and then that phone's screens. It is one screen on
 * top of whatever the app showed, so leaving car mode is going back (see car-gate.ts).
 */
export default function Car() {
  const router = useRouter();
  const { seat, parent } = useCar();
  const [picked, pick] = useState<'seat' | 'parent' | null>(null);
  const leave = () => { if (router.canGoBack()) router.back(); };
  const choose = () => pick(null);
  // Car mode may already be running (the app was closed and opened again): show that side.
  const side = seat ? 'seat' : parent ? 'parent' : picked;
  if (side === 'seat') return <SeatView back={choose} done={leave} />;
  if (side === 'parent') return <ParentView back={choose} done={leave} />;
  return <Choose pick={pick} leave={leave} />;
}

function Choose({ pick, leave }: { pick: (side: 'seat' | 'parent') => void; leave: () => void }) {
  const t = useT();
  return (
    <Screen top>
      <LinkButton title={t.common.back} onPress={leave} />
      <Heading title={t.car.title} sub={t.car.intro} />
      <View style={styles.wifi}>
        <Text style={styles.wifiTitle}>{t.car.wifiTitle}</Text>
        <Rich text={t.car.wifiBody} style={styles.wifiBody} />
      </View>
      <View style={{ gap: 10 }}>
        <Row title={t.car.seat} sub={t.car.seatHint} onPress={() => pick('seat')} />
        <Row title={t.car.parent} sub={t.car.parentHint} onPress={() => pick('parent')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wifi: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: '#eef0fb', borderWidth: 1, borderColor: '#d6d9f3' },
  wifiTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  wifiBody: { fontSize: 15, lineHeight: 21, color: colors.text },
});
