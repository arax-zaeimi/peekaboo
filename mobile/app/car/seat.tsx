import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { codeFromCarQr } from '../../../src/client/lib/direct';
import { lightColor } from '../../../src/client/lib/light';
import { startSeat, stopSeat, useCar } from '../../src/car-runtime';
import type { CarSeat } from '../../src/car-seat';
import { SERVER_ORIGIN } from '../../src/config';
import { HoldButton } from '../../src/hold-button';
import { errorText, Rich, useT } from '../../src/i18n';
import { QrCode } from '../../src/qr-code';
import { Scanner } from '../../src/scanner';
import { Button, colors, ErrorText, Heading, LinkButton, Screen } from '../../src/ui';

/** Car mode, on the phone that goes on the car seat. */
export default function Seat() {
  const { seat } = useCar();
  return seat ? <Running seat={seat} /> : <Start />;
}

function useLeave() {
  const router = useRouter();
  return { back: () => (router.canGoBack() ? router.back() : router.replace('/')), stop: () => { stopSeat(); router.replace('/'); } };
}

function Start() {
  const t = useT();
  const leave = useLeave();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      await startSeat({ title: t.hub.carApp.keepTitle, text: t.hub.carApp.keepText });
    } catch (e) {
      setError(t.hub.carApp.cameraBlocked(errorText(e, t)));
    }
    setBusy(false);
  };
  return (
    <Screen top>
      <LinkButton title={t.common.back} onPress={leave.back} />
      <Heading title={t.car.seatTitle} sub={t.hub.carApp.intro} />
      <ErrorText text={error} />
      <Button title={busy ? t.car.starting : t.car.start} busy={busy} onPress={() => void go()} />
    </Screen>
  );
}

function Running({ seat }: { seat: CarSeat }) {
  const t = useT();
  const leave = useLeave();
  if (seat.step === 'live') return <Live seat={seat} stop={leave.stop} />;
  return (
    <Screen top>
      <Heading title={t.car.seatTitle} />
      {seat.step === 'code' ? <Code seat={seat} /> : null}
      {seat.step === 'scan' ? <ScanBack seat={seat} /> : null}
      {seat.step === 'connecting' ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.big}>{t.car.connecting}</Text>
        </View>
      ) : null}
      {seat.step === 'lost' ? (
        <>
          <View style={styles.warn}>
            <Text style={styles.warnTitle}>{seat.problem === 'failed' ? t.car.failedTitle : t.car.lostTitle}</Text>
            <Text style={styles.text}>{seat.problem === 'failed' ? t.car.failed : t.car.lostBody}</Text>
          </View>
          <Button title={t.car.connectAgain} onPress={() => void seat.newCode()} />
        </>
      ) : null}
      <LinkButton title={t.hub.carApp.stopCar} danger onPress={leave.stop} />
    </Screen>
  );
}

/** Step 1: this phone's code, for the other phone to scan. */
function Code({ seat }: { seat: CarSeat }) {
  const t = useT();
  if (seat.problem) {
    return (
      <>
        <ErrorText text={seat.problem === 'noNetwork' ? t.car.noNetwork : t.errors.generic} />
        <Button title={t.hub.carApp.again} onPress={() => void seat.newCode()} />
      </>
    );
  }
  return (
    <>
      <Text style={styles.step}>{t.car.step(1, 2)}</Text>
      <Rich text={t.car.showCode} style={styles.big} />
      <View style={styles.center}>{seat.code ? <QrCode text={seat.code} size={300} /> : <ActivityIndicator size="large" color={colors.primary} />}</View>
      <Button title={t.car.scanNext} disabled={!seat.code} onPress={() => seat.showScanner(true)} />
      <LinkButton title={t.car.newCode} onPress={() => void seat.newCode()} />
    </>
  );
}

/** Step 2: scan the code the other phone shows back. */
function ScanBack({ seat }: { seat: CarSeat }) {
  const t = useT();
  return (
    <>
      <Text style={styles.step}>{t.car.step(2, 2)}</Text>
      <Text style={styles.big}>{t.car.scanBack}</Text>
      <Scanner read={(x) => codeFromCarQr(x, 'answer', SERVER_ORIGIN)} wrong={t.car.notAnswerCode} onCode={(c) => void seat.accept(c)} />
      <LinkButton title={t.car.backToCode} onPress={() => seat.showScanner(false)} />
    </>
  );
}

/** Connected: a dark screen, with the night light if the other phone turned it on. */
function Live({ seat, stop }: { seat: CarSeat; stop: () => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [options, setOptions] = useState(false);
  // The text fades almost away after a moment, so the screen gives off next to no light.
  const [dim, setDim] = useState(false);
  useEffect(() => {
    setDim(false);
    if (options) return;
    const id = setTimeout(() => setDim(true), 15_000);
    return () => clearTimeout(id);
  }, [options, seat.cameraOn]);
  const lit = seat.light > 0;
  const say = seat.problem === 'camera' ? t.hub.carApp.blockedNow : seat.cameraOn ? t.car.live : t.hub.carApp.cameraOffSeat;
  return (
    <View style={[styles.fill, { backgroundColor: lit ? lightColor(seat.light) : '#000' }]}>
      <StatusBar hidden />
      {lit ? null : (
        <View style={[styles.liveText, { opacity: dim ? 0.1 : 0.4 }]} pointerEvents="none">
          <View style={[styles.dot, !seat.cameraOn && styles.dotOff]} />
          <Text style={styles.liveTitle}>{say}</Text>
          <Text style={styles.liveHint}>{t.hub.carApp.liveHint}</Text>
        </View>
      )}
      <HoldButton top={insets.top + 12} label={t.car.holdAria} onOpen={() => setOptions(true)} />
      {options ? (
        <View style={styles.options} accessibilityViewIsModal>
          <View style={styles.optionsBody}>
            {seat.cameras > 1 && seat.cameraOn ? (
              <Button title={t.car.switchCamera} variant="outline" onPress={() => void seat.setCamera(seat.facing === 'user' ? 'environment' : 'user')} />
            ) : null}
            <Button title={seat.cameraOn ? t.watch.tools.stopCamera : t.watch.tools.startCamera} variant="outline" onPress={() => void seat.setCameraOn(!seat.cameraOn)} />
            <Button title={t.hub.carApp.stopCar} onPress={stop} />
            <LinkButton title={t.common.close} onPress={() => setOptions(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  step: { fontSize: 14, fontWeight: '700', color: colors.primary },
  big: { fontSize: 18, lineHeight: 25, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 21, color: colors.text },
  warn: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: '#fff6e5', borderWidth: 1, borderColor: '#f1d9a6' },
  warnTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  liveText: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2e9d5b' },
  dotOff: { backgroundColor: '#888' },
  liveTitle: { color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  liveHint: { color: '#fff', fontSize: 14, textAlign: 'center' },
  options: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.88)', justifyContent: 'center', padding: 24 },
  optionsBody: { gap: 12, backgroundColor: colors.background, borderRadius: 18, padding: 18 },
});
