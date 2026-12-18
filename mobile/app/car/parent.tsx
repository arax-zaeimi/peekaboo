import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RTCView } from 'react-native-webrtc';
import { codeFromCarQr, NoNetworkError } from '../../../src/client/lib/direct';
import { START_LIGHT } from '../../../src/client/lib/light';
import { platform } from '../../../src/client/lib/platform';
import type { CarParent } from '../../src/car-parent';
import { startParent, stopParent, useCar } from '../../src/car-runtime';
import { SERVER_ORIGIN } from '../../src/config';
import { Rich, useFormat, useT } from '../../src/i18n';
import { Meter } from '../../src/meter';
import { QrCode } from '../../src/qr-code';
import { Scanner } from '../../src/scanner';
import { Button, Card, Chip, colors, ErrorText, Heading, LinkButton, Screen, Stepper } from '../../src/ui';

/** Car mode, on the phone that stays with the parent. */
export default function Parent() {
  const { parent } = useCar();
  return parent ? <Running parent={parent} /> : <Scan />;
}

function useLeave() {
  const router = useRouter();
  return { back: () => (router.canGoBack() ? router.back() : router.replace('/')), stop: () => { stopParent(); router.replace('/'); } };
}

/** Step 1: scan the code on the car seat phone. */
function Scan() {
  const t = useT();
  const leave = useLeave();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const join = async (code: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await startParent(code, { title: t.hub.carApp.listenTitle, text: t.hub.carApp.listenText });
    } catch (e) {
      setError(e instanceof NoNetworkError ? t.car.noNetwork : t.car.notCarCode);
    }
    setBusy(false);
  };
  return (
    <Screen top>
      <LinkButton title={t.common.back} onPress={leave.back} />
      <Heading title={t.car.parentTitle} />
      <Text style={styles.step}>{t.car.step(1, 2)}</Text>
      <Text style={styles.big}>{t.car.scanSeat}</Text>
      {busy ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : (
        <Scanner read={(x) => codeFromCarQr(x, 'offer', SERVER_ORIGIN)} wrong={t.car.notCarCode} onCode={(c) => void join(c)} />
      )}
      <ErrorText text={error} />
    </Screen>
  );
}

function Running({ parent: p }: { parent: CarParent }) {
  const t = useT();
  const leave = useLeave();
  if (p.step === 'live') return <Live parent={p} stop={leave.stop} />;
  return (
    <Screen top>
      <Heading title={t.car.parentTitle} />
      {p.step === 'show' ? (
        <>
          <Text style={styles.step}>{t.car.step(2, 2)}</Text>
          <Text style={styles.big}>{t.car.showBack}</Text>
          <View style={styles.center}>{p.answer ? <QrCode text={p.answer} size={300} /> : <ActivityIndicator size="large" color={colors.primary} />}</View>
          <View style={styles.row}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.note}>{t.car.waiting}</Text>
          </View>
        </>
      ) : null}
      {p.step === 'lost' ? (
        <View style={styles.warn}>
          <Text style={styles.warnTitle}>{t.car.lostTitle}</Text>
          <Rich text={t.car.lostParent} style={styles.text} />
        </View>
      ) : null}
      {p.step === 'lost' ? <Button title={t.car.scanAgain} onPress={() => { stopParent(); }} /> : null}
      <LinkButton title={t.car.stop} danger onPress={leave.stop} />
    </Screen>
  );
}

/** Watching: the picture and sound from the car seat phone, and what can be done about it. */
function Live({ parent: p, stop }: { parent: CarParent; stop: () => void }) {
  const t = useT();
  const f = useFormat();
  const st = p.status;
  const [limit, setLimit] = useState(60);
  useEffect(() => { void platform().kv.get<{ sound: number }>('thresholds').then((v) => { if (v) setLimit(v.sound); }); }, []);
  const light = st?.light ?? 0;
  const off = st?.camera === false;
  return (
    <Screen top>
      <View style={styles.header}>
        <Text style={styles.name} numberOfLines={1}>{t.car.title}</Text>
        <Text style={[styles.badge, styles.badgeLive]}>{t.car.direct}</Text>
      </View>

      <View style={styles.video}>
        {p.remote && !off ? <RTCView streamURL={(p.remote as unknown as { toURL(): string }).toURL()} objectFit="contain" style={StyleSheet.absoluteFill} /> : null}
        {!p.remote || off ? (
          <View style={styles.overlay}>
            <Text style={styles.overlayText}>{off ? t.hub.carApp.cameraOffParent : t.watch.states.connecting}</Text>
          </View>
        ) : null}
      </View>

      {p.loud ? <Text style={styles.loud}>{t.car.loud}</Text> : null}
      {st?.battery ? <Text style={styles.note}>{t.car.battery(st.battery.level, st.battery.charging)}</Text> : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
        <Chip title={p.muted ? t.watch.tools.muted : t.watch.tools.sound} on={!p.muted} onPress={() => p.setMuted(!p.muted)} />
        <Chip title={p.talking ? t.watch.tools.stopTalking : t.watch.tools.talk} on={p.talking} onPress={() => void p.talk(!p.talking)} />
        {(st?.cameras ?? 0) > 1 && !off ? (
          <Chip title={t.watch.tools.switchCamera} onPress={() => p.send({ type: 'camera', facing: st?.facing === 'environment' ? 'user' : 'environment' })} />
        ) : null}
        {st && 'camera' in st ? (
          <Chip title={off ? t.watch.tools.startCamera : t.watch.tools.stopCamera} on={off} onPress={() => p.send({ type: 'cam', on: off })} />
        ) : null}
        {st && 'light' in st ? <Chip title={t.watch.tools.light} on={light > 0} onPress={() => p.send({ type: 'light', level: light ? 0 : START_LIGHT })} /> : null}
      </ScrollView>
      <ErrorText text={p.problem === 'mic' ? t.watch.micError : ''} />

      {light > 0 ? (
        <Card title={t.watch.light.title}>
          <Stepper value={light} shown={f.digits(t.watch.light.percent(light))} min={1} max={100} step={5} label={t.watch.light.aria} onChange={(level) => p.send({ type: 'light', level })} />
          <Text style={styles.note}>{t.watch.light.hint}</Text>
        </Card>
      ) : null}

      <Card>
        <Meter label={t.watch.sound} value={st?.sound} mark={limit} color={colors.primary} shown={st ? f.digits(st.sound) : '–'} />
      </Card>

      <Button title={t.hub.carApp.stopCar} variant="outline" onPress={stop} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  step: { fontSize: 14, fontWeight: '700', color: colors.primary },
  big: { fontSize: 18, lineHeight: 25, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 21, color: colors.text },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
  warn: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: '#fff6e5', borderWidth: 1, borderColor: '#f1d9a6' },
  warnTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  name: { flex: 1, fontSize: 24, fontWeight: '800', color: colors.text },
  badge: { fontSize: 13, fontWeight: '700', color: colors.muted, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  badgeLive: { color: '#2e9d5b', borderColor: '#2e9d5b' },
  video: { aspectRatio: 4 / 3, backgroundColor: '#000', borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 6 },
  overlayText: { color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  loud: { padding: 12, borderRadius: 12, backgroundColor: colors.primary, color: colors.onPrimary, fontWeight: '800', textAlign: 'center', overflow: 'hidden' },
  tools: { gap: 8, paddingVertical: 2 },
});
