// The camera viewfinder that reads a Peekaboo QR code. Frames are decoded on this phone only.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { codeFromQr } from '../../src/client/lib/pair-link';
import { SERVER_ORIGIN } from './config';
import { useT } from './i18n';
import { LinkButton } from './ui';

/** Calls `onCode` for each pairing code it sees; `ignore` lists codes that already failed. */
export function Scanner({ onCode, ignore }: { onCode: (code: string) => void; ignore: Set<string> }) {
  const t = useT();
  const [permission, ask] = useCameraPermissions();
  const [note, setNote] = useState<string | null>(null);
  const last = useRef('');
  // Ask once when the screen opens; after a refusal the person can still allow it with the button.
  const asked = useRef(false);
  useEffect(() => {
    if (!permission || asked.current) return;
    asked.current = true;
    if (!permission.granted && permission.canAskAgain) void ask();
  }, [permission]); // eslint-disable-line react-hooks/exhaustive-deps

  if (permission && !permission.granted) {
    return (
      <View style={[styles.frame, styles.off]}>
        <Text style={styles.offText}>{t.scanner.cameraOff}</Text>
        <LinkButton title={t.scanner.allow} onPress={() => void (permission.canAskAgain ? ask() : Linking.openSettings())} />
      </View>
    );
  }
  return (
    <View style={styles.frame}>
      {permission ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (data === last.current) return; // the camera reports the same code many times a second
            last.current = data;
            const r = codeFromQr(data, SERVER_ORIGIN);
            if (!('code' in r)) { setNote(r.error === 'other-site' ? t.scanner.otherSite : t.scanner.notOurs); return; }
            if (ignore.has(r.code)) return;
            setNote(t.scanner.found);
            onCode(r.code);
          }}
        />
      ) : null}
      <View pointerEvents="none" style={styles.target} />
      <Text style={styles.note}>{note ?? t.scanner.point}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' },
  target: { position: 'absolute', top: '18%', bottom: '18%', start: '18%', end: '18%', borderWidth: 4, borderColor: 'rgba(255,255,255,0.85)', borderRadius: 24 },
  note: { position: 'absolute', start: 0, end: 0, bottom: 0, padding: 12, textAlign: 'center', color: '#fff', fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.5)' },
  off: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, aspectRatio: 2 },
  offText: { color: '#fff', textAlign: 'center', fontSize: 15 },
});
