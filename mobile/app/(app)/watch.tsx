import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RTCView } from 'react-native-webrtc';
import { ParentCall, type CallState } from '../../../src/client/lib/call';
import { useT } from '../../src/i18n';
import { useSession } from '../../src/session';
import { Button, colors, Screen } from '../../src/ui';

/** Watching one baby screen live: video and sound straight from the baby screen, end to end encrypted. */
export default function Watch() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const baby = session.trustedPeer(id);
  const name = session.device(id)?.name ?? '';
  const [state, setState] = useState<CallState>('connecting');
  const [stream, setStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    if (!baby || baby.role !== 'baby') return;
    const c = new ParentCall(session.identity, baby, session.sig, () => session.ice(), {
      state: setState,
      stream: setStream,
      status: () => {},
    });
    void c.start();
    // Connect at once when the baby screen comes online, without waiting for the next retry.
    const unsubscribe = session.subscribe(() => { if (session.online.has(id)) c.kick(); });
    return () => { unsubscribe(); c.hangup(); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = t.watch.states[state];
  return (
    <Screen>
      <Text style={styles.name}>{name}</Text>
      <View style={styles.video}>
        {stream ? <RTCView streamURL={(stream as unknown as { toURL(): string }).toURL()} objectFit="contain" style={StyleSheet.absoluteFill} /> : null}
        {state !== 'live' || !stream ? <Text style={styles.overlay}>{state === 'connecting' ? t.watch.connectingSecurely : label}</Text> : null}
      </View>
      <Text style={[styles.state, state === 'live' && styles.live]}>{label}</Text>
      <Button title={t.common.back} variant="outline" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 24, fontWeight: '800', color: colors.text },
  video: { aspectRatio: 3 / 4, backgroundColor: '#000', borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  overlay: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center', padding: 16 },
  state: { fontSize: 15, color: colors.muted },
  live: { color: '#2e9d5b', fontWeight: '700' },
});
