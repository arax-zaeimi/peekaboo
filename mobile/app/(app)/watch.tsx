import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, Vibration, View } from 'react-native';
import InCallManager from 'react-native-incall-manager';
import { RTCView } from 'react-native-webrtc';
import type { BabyCommand, BabyStatus, Mode } from '../../../src/shared/protocol';
import { AlertWatcher, type AlertKind, type Thresholds } from '../../../src/client/lib/alerts';
import { ParentCall, type CallState } from '../../../src/client/lib/call';
import { START_LIGHT } from '../../../src/client/lib/light';
import { platform } from '../../../src/client/lib/platform';
import { useFormat, useT } from '../../src/i18n';
import { useSession } from '../../src/session';
import { Button, Card, Chip, colors, Screen, Stepper } from '../../src/ui';

const AMBIENT = ['noise', 'heart', 'lullaby'] as const;
const DEFAULT_THRESHOLDS: Thresholds = { sound: 60, motion: 25 };

interface LogEntry { at: Date; kind: AlertKind; urgent: boolean }
interface Photo { uri: string; at: Date }

/** Watching one baby screen live: video and sound straight from the baby screen, end to end encrypted. */
export default function Watch() {
  const t = useT();
  const f = useFormat();
  const router = useRouter();
  const session = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const baby = session.trustedPeer(id);
  const name = session.device(id)?.name ?? '';
  const [state, setState] = useState<CallState>('connecting');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [st, setSt] = useState<BabyStatus | null>(null);
  const [muted, setMuted] = useState(false);
  const [talking, setTalking] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [th, setTh] = useState<Thresholds>(DEFAULT_THRESHOLDS);
  const call = useRef<ParentCall | null>(null);
  const watcher = useRef(new AlertWatcher());
  const thRef = useRef(th);
  thRef.current = th;
  const [error, setError] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [snapping, setSnapping] = useState(false);
  const [age, setAge] = useState<number | null>(null);

  const alertNow = useCallback((kind: AlertKind, quiet = false) => {
    setLog((l) => [{ at: new Date(), kind, urgent: !quiet }, ...l].slice(0, 30));
    if (!quiet) Vibration.vibrate([0, 400, 200, 400]);
  }, []);

  // Alert levels are kept on this phone.
  useEffect(() => { void platform().kv.get<Thresholds>('thresholds').then((v) => { if (v) setTh(v); }); }, []);
  const changeTh = (next: Thresholds) => { setTh(next); void platform().kv.set('thresholds', next); };

  // The call. The phone's screen stays on and the sound comes out of the loudspeaker while it runs.
  useEffect(() => {
    if (!baby || baby.role !== 'baby') return;
    InCallManager.start({ media: 'video' });
    InCallManager.setKeepScreenOn(true);
    InCallManager.setForceSpeakerphoneOn(true);
    const c = new ParentCall(session.identity, baby, session.sig, () => session.ice(), {
      state: (x) => { setState(x); if (x === 'security') alertNow('security'); },
      stream: setStream,
      status: (x) => { setSt(x); for (const a of watcher.current.status(x, thRef.current)) alertNow(a.kind, a.quiet); },
    });
    call.current = c;
    void c.start();
    // Connect at once when the baby screen comes online, without waiting for the next retry.
    const unsubscribe = session.subscribe(() => { if (session.online.has(id)) c.kick(); });
    const watchdog = setInterval(() => { if (watcher.current.silent()) alertNow('noSignal'); }, 2000);
    return () => {
      clearInterval(watchdog);
      unsubscribe();
      c.hangup();
      call.current = null;
      InCallManager.setKeepScreenOn(false);
      InCallManager.stop();
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { stream?.getAudioTracks().forEach((track) => { track.enabled = !muted; }); }, [stream, muted]);

  const send = (cmd: BabyCommand) => call.current?.send(cmd);
  const talk = (on: boolean) => {
    setTalking(on);
    setError('');
    call.current?.setTalk(on).catch(() => { setTalking(false); setError(t.watch.micError); });
  };

  // Full quality from the baby screen's own camera, kept in the app's cache until the phone clears it.
  const takePhoto = async () => {
    if (snapping) return;
    setSnapping(true);
    setError('');
    const bytes = await call.current?.requestPhoto(10_000);
    setSnapping(false);
    if (!bytes) { setError(t.watch.photoFailed); return; }
    const at = new Date();
    const file = new File(Paths.cache, `peekaboo-${at.getTime()}.jpg`);
    file.create();
    file.write(bytes);
    setPhotos((list) => [{ uri: file.uri, at }, ...list].slice(0, 30));
  };
  const sharePhoto = (p: Photo) => { void Sharing.shareAsync(p.uri, { mimeType: 'image/jpeg', dialogTitle: t.watch.share }).catch(() => {}); };

  const live = state === 'live';
  const months = age ?? st?.months ?? 2;
  // A phone as the baby screen only watches: no scenes or sounds, movement, photos or night view.
  const basic = !!st?.basic;
  const nameOf = (other: string) => session.device(other)?.name ?? t.watch.someone;
  const also = (st?.watching ?? []).filter((other) => other !== session.identity.id).map(nameOf);
  const shownBy = st?.showingParentId && st.showingParentId !== session.identity.id ? nameOf(st.showingParentId) : '';
  const light = live ? st?.light ?? 0 : 0;
  const label = t.watch.states[state];

  return (
    <Screen top>
      <View style={styles.header}>
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        <Text style={[styles.badge, live && styles.badgeLive]}>{label}</Text>
      </View>

      <View style={styles.video}>
        {stream ? <RTCView streamURL={(stream as unknown as { toURL(): string }).toURL()} objectFit="contain" style={StyleSheet.absoluteFill} /> : null}
        {!live || !stream ? (
          <View style={styles.overlay}>
            <Text style={styles.overlayText}>{state === 'connecting' ? t.watch.connectingSecurely : label}</Text>
            {state === 'not-started' ? <Text style={styles.overlayHint}>{t.watch.tapStart}</Text> : null}
            {state === 'stopped' ? (
              <>
                <Text style={styles.overlayHint}>{t.watch.stoppedHint}</Text>
                <Button title={t.watch.tools.startCamera} onPress={() => void call.current?.start()} />
              </>
            ) : null}
          </View>
        ) : null}
      </View>

      {also.length > 0 || shownBy ? (
        <Text style={styles.note}>
          {[also.length ? t.watch.alsoWatching(also.join(t.watch.listJoin)) : '', shownBy ? t.watch.onScreen(shownBy) : ''].filter(Boolean).join(' · ')}
        </Text>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
        <Chip title={muted ? t.watch.tools.muted : t.watch.tools.sound} on={!muted} onPress={() => setMuted(!muted)} />
        <Chip title={talking ? t.watch.tools.stopTalking : t.watch.tools.talk} on={talking} disabled={!live} onPress={() => talk(!talking)} />
        {(st?.cameras ?? 0) > 1 ? (
          <Chip title={t.watch.tools.switchCamera} disabled={!live} onPress={() => send({ type: 'camera', facing: st?.facing === 'environment' ? 'user' : 'environment' })} />
        ) : null}
        {basic ? null : <Chip title={snapping ? '…' : t.watch.tools.photo} disabled={!live || snapping} onPress={() => void takePhoto()} />}
        {basic ? <Chip title={t.watch.tools.stopCamera} disabled={!live} onPress={() => send({ type: 'stop' })} /> : null}
        {basic ? null : <Chip title={t.watch.tools.night} on={!!st?.night} disabled={!live} onPress={() => send({ type: 'night', on: !st?.night })} />}
        <Chip title={t.watch.tools.light} on={light > 0} disabled={!live} onPress={() => send({ type: 'light', level: light ? 0 : START_LIGHT })} />
      </ScrollView>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {light > 0 ? (
        <Card title={t.watch.light.title}>
          <Stepper value={light} shown={f.digits(t.watch.light.percent(light))} min={1} max={100} step={5} label={t.watch.light.aria} onChange={(level) => send({ type: 'light', level })} />
          <Text style={styles.note}>{t.watch.light.hint}</Text>
        </Card>
      ) : null}

      {photos.length > 0 ? (
        <Card title={t.watch.photos}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
            {photos.map((p) => (
              <Pressable key={p.uri} accessibilityRole="button" accessibilityLabel={t.watch.photoAlt(f.timeOfDay(p.at))} onPress={() => sharePhoto(p)}>
                <Image source={{ uri: p.uri }} style={styles.thumb} />
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.note}>{t.hub.monitor.photoSave}</Text>
        </Card>
      ) : null}

      <Card>
        <Meter label={t.watch.sound} value={st?.sound} mark={th.sound} color={colors.primary} shown={st ? f.digits(st.sound) : '–'} />
        {basic ? null : <Meter label={t.watch.movement} value={st?.motion} mark={th.motion} color="#2bb3a3" shown={st ? f.digits(st.motion) : '–'} />}
      </Card>

      <Card title={t.watch.screen}>
        <View style={styles.row}>
          {((basic ? ['rest', 'sleep'] : ['play', 'rest', 'sleep']) as Mode[]).map((m) => (
            <Chip key={m} title={t.modes[m]} on={st?.mode === m} disabled={!st} onPress={() => send({ type: 'mode', mode: m })} />
          ))}
        </View>
        <Text style={styles.note}>
          {!st ? t.watch.waiting
            : basic ? `${st.mode === 'rest' ? t.watch.restNote : t.watch.sleepNote} ${t.hub.phoneBaby.scenesNote}`
            : st.mode === 'play' ? (st.left == null ? t.watch.playing : t.watch.playingLeft(f.clock(st.left)))
              : st.mode === 'rest' ? t.watch.restNote : t.watch.sleepNote}
          {st?.battery ? t.watch.battery(st.battery.level, st.battery.charging) : ''}
        </Text>
        {st && !basic && (st.mode === 'rest' || (st.mode === 'play' && st.left != null && st.left < 120)) ? (
          <Button title={t.watch.tenMore} variant="outline" onPress={() => send({ type: 'extend' })} />
        ) : null}

        {basic ? null : <>
        <Text style={styles.label}>{t.babySetup.ageTitle}</Text>
        <Stepper value={months} shown={t.age(months)} min={0} max={36} step={1} disabled={!st} label={t.babySetup.ageAria} onChange={(m) => { setAge(m); send({ type: 'age', months: m }); setTimeout(() => setAge(null), 1500); }} />

        <Text style={styles.sectionTitle}>{t.watch.soundsTitle}</Text>
        <View style={styles.row}>
          {AMBIENT.map((k) => (
            <Chip key={k} title={t.watch.ambient[k]} on={!!st?.ambient.includes(k)} disabled={!st} onPress={() => send({ type: 'ambient', sound: k, on: !st?.ambient.includes(k) })} />
          ))}
        </View>
        <Text style={styles.label}>{t.watch.volume}</Text>
        <Stepper value={st?.volume ?? 0.5} shown={f.digits(`${Math.round((st?.volume ?? 0.5) * 100)}%`)} min={0} max={1} step={0.1} disabled={!st} label={t.watch.volume} onChange={(value) => send({ type: 'volume', value })} />
        </>}
      </Card>

      <Card title={t.watch.alerts}>
        <Text style={styles.label}>{t.watch.soundAria}</Text>
        <Stepper value={th.sound} shown={f.digits(th.sound)} min={20} max={95} step={5} label={t.watch.soundAria} onChange={(sound) => changeTh({ ...th, sound })} />
        {basic ? null : <>
        <Text style={styles.label}>{t.watch.motionAria}</Text>
        <Stepper value={th.motion} shown={f.digits(th.motion)} min={5} max={80} step={5} label={t.watch.motionAria} onChange={(motion) => changeTh({ ...th, motion })} />
        </>}
        {log.length === 0 ? <Text style={styles.note}>{t.watch.noAlerts}</Text> : null}
        {log.map((e, i) => (
          <View key={i} style={[styles.logRow, e.urgent && styles.logUrgent]}>
            <View style={styles.logHead}>
              <Text style={styles.logTitle}>{t.watch.alert[`${e.kind}Title`]}</Text>
              <Text style={styles.note}>{f.timeOfDay(e.at)}</Text>
            </View>
            <Text style={styles.note}>{t.watch.alert[`${e.kind}Body`]}</Text>
          </View>
        ))}
      </Card>

      <Button title={t.common.back} variant="outline" onPress={() => router.back()} />
    </Screen>
  );
}

/** A level from 0 to 100, with a mark where an alert starts. */
function Meter({ label, value, mark, color, shown }: { label: string; value?: number; mark: number; color: string; shown: string }) {
  return (
    <View style={styles.meter} accessible accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: value ?? 0 }}>
      <View style={styles.logHead}><Text style={styles.label}>{label}</Text><Text style={styles.label}>{shown}</Text></View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${value ?? 0}%`, backgroundColor: color }]} />
        <View style={[styles.mark, { start: `${mark}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  name: { flex: 1, fontSize: 24, fontWeight: '800', color: colors.text },
  badge: { fontSize: 13, fontWeight: '700', color: colors.muted, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  badgeLive: { color: '#2e9d5b', borderColor: '#2e9d5b' },
  video: { aspectRatio: 4 / 3, backgroundColor: '#000', borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 6 },
  overlayText: { color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  overlayHint: { color: '#ffffffcc', fontSize: 14, textAlign: 'center' },
  tools: { gap: 8, paddingVertical: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
  label: { fontSize: 15, fontWeight: '700', color: colors.text },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 4 },
  error: { color: colors.danger, fontSize: 14 },
  meter: { gap: 6 },
  track: { height: 10, borderRadius: 5, backgroundColor: '#ececf2', overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, start: 0, borderRadius: 5 },
  mark: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#1d1b2a99' },
  logRow: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, gap: 2 },
  logUrgent: { borderColor: '#5a4fd166', backgroundColor: '#5a4fd10d' },
  logHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  thumb: { width: 96, height: 72, borderRadius: 10, backgroundColor: '#000' },
  logTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
});
