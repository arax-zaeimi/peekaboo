import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RTCView } from 'react-native-webrtc';
import { formatCode } from '../../../src/shared/crypto';
import { api } from '../../../src/client/lib/api';
import {
  adoptionCode, approveClaim, cancelInvite, createInvite, forgetDevice, joinFamily, openInvite, reviewClaims,
} from '../../../src/client/lib/identity';
import { lightColor } from '../../../src/client/lib/light';
import { platform } from '../../../src/client/lib/platform';
import type { Session } from '../../../src/client/lib/session';
import type { PhoneBaby, PhoneMode } from '../../src/baby-engine';
import { BabyStage } from '../../src/baby-stage';
import { arm, babyEngine, disarm, useBabyEngine } from '../../src/baby-runtime';
import { sessionEnded, start as restartApp } from '../../src/auth';
import { SERVER_HOST, SERVER_ORIGIN } from '../../src/config';
import { errorText, Rich, useFormat, useT } from '../../src/i18n';
import { confirm } from '../../src/confirm';
import { HoldButton } from '../../src/hold-button';
import { moving } from '../../src/moving';
import { QrCode } from '../../src/qr-code';
import { useSession } from '../../src/session';
import { Button, Card, colors, ErrorText, Heading, LinkButton, Loading, Notice, Screen, Segmented, Stepper } from '../../src/ui';

export default function BabyHome() {
  const t = useT();
  const s = useSession();
  const engine = useBabyEngine();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useAutoApprove(s);

  const start = useCallback(async () => {
    setError('');
    try {
      await arm(s, { title: t.hub.phoneBaby.keepTitle, text: t.hub.phoneBaby.keepText });
      await platform().kv.set('running', true);
    } catch (e) {
      await platform().kv.set('running', false);
      setError(t.hub.phoneBaby.cameraBlocked(errorText(e, t)));
    }
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  // A phone that restarts goes back to watching on its own. If the app was only closed, the baby
  // screen is still running (see baby-runtime.ts) and this screen just shows it.
  useEffect(() => {
    void (async () => {
      if (!babyEngine() && (await platform().kv.get<boolean>('running'))) await start();
      setReady(true);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return <Loading />;
  return engine ? <Running s={s} engine={engine} /> : <StartPage s={s} error={error} onStart={() => void start()} />;
}

/** The baby screen approves parents who used one of its codes (they had to be in the room to scan it). */
function useAutoApprove(s: Session) {
  useEffect(() => {
    const run = async () => {
      for (const r of await reviewClaims().catch(() => [])) {
        if (r.verified && r.auto) {
          await approveClaim(s.identity, s.familyId, r.claim).catch(() => {});
          void s.refresh();
        }
      }
    };
    void run();
    return s.sig.on((m) => { if (m.t === 'invite-claimed') void run(); });
  }, [s]);
}

function StartPage({ s, error, onStart }: { s: Session; error: string; onStart: () => void }) {
  const t = useT();
  const parents = s.devices.filter((d) => d.role === 'parent' && d.trusted && s.online.has(d.id)).length;
  return (
    <Screen>
      <Heading title={s.me.device.name} sub={t.baby.placeIntro} />
      <Text style={styles.note}>{t.hub.phoneBaby.intro}</Text>
      <Text style={styles.note}>{t.hub.phoneBaby.scenesNote}</Text>
      <ErrorText text={error} />
      <Button title={t.baby.start} onPress={onStart} />
      <Text style={styles.note}>{s.sig.up ? t.baby.parentsOnline(parents) : t.common.connecting}</Text>
      <Disconnect s={s} />
    </Screen>
  );
}

/** Turns the baby screen off, and remembers that, so the phone does not start it again on its own. */
function turnOff(): void {
  disarm();
  void platform().kv.set('running', false);
}

function Disconnect({ s }: { s: Session }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!(await confirm({ title: t.baby.disconnectTitle, body: t.baby.disconnectBody, action: t.baby.disconnectAction, cancel: t.common.cancel }))) return;
    setBusy(true);
    try {
      const alone = s.devices.every((d) => d.id === s.identity.id);
      if (alone) await api.deleteFamily(); else await api.remove(s.identity.id);
    } catch { /* removed anyway below */ }
    turnOff();
    await forgetDevice();
    await sessionEnded();
  };
  return <LinkButton title={busy ? t.common.connecting : t.baby.disconnect} danger onPress={() => void go()} />;
}

function Running({ s, engine: e }: { s: Session; engine: PhoneBaby }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const parents = s.devices.filter((d) => d.role === 'parent' && d.trusted);
  // With no parents yet, show the code straight away: that is how the first parent connects.
  const [panel, setPanel] = useState(() => parents.length === 0);

  // Back from another app or a call: the phone may have taken the camera back, so check it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') e.recover(); });
    return () => sub.remove();
  }, [e]);

  const light = e.light;
  const watching = e.watching.length > 0;
  return (
    <View style={[styles.fill, { backgroundColor: '#000' }]}>
      <StatusBar hidden />
      {/* Scenes, the quiet moon and the sounds: the web baby screen's, in a WebView. */}
      <BabyStage engine={e} />
      {e.shown ? <RTCView streamURL={(e.shown as unknown as { toURL(): string }).toURL()} objectFit="cover" style={StyleSheet.absoluteFill} /> : null}
      {!e.shown && !light && e.mode === 'rest' && !e.hasStage ? <Moon /> : null}
      {light ? <View style={[StyleSheet.absoluteFill, { backgroundColor: lightColor(light) }]} /> : null}
      {watching ? <View style={[styles.dot, { top: insets.top + 16 }]} accessibilityLabel={t.baby.watchingDot} /> : null}
      <HoldButton top={insets.top + 12} label={t.baby.holdAria} hint={parents.length === 0 ? t.baby.holdHint : undefined} onOpen={() => setPanel(true)} />
      {panel ? <Panel s={s} engine={e} close={() => setPanel(false)} stop={turnOff} /> : null}
    </View>
  );
}

/** A dim crescent moon, as on the web baby screen's rest mode. */
function Moon() {
  return (
    <View style={styles.moonBox} pointerEvents="none">
      <View style={styles.moon} />
      <View style={styles.moonShade} />
    </View>
  );
}

interface ShownCode { code: string; lookupId: string }

function Panel({ s, engine, close, stop }: { s: Session; engine: PhoneBaby; close: () => void; stop: () => void }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState<ShownCode | null>(null);
  const [err, setErr] = useState('');
  const [joining, setJoining] = useState<string | null>(null);
  const codeRef = useRef<ShownCode | null>(null);
  const parents = s.devices.filter((d) => d.role === 'parent');

  // A fresh code while the panel is open, renewed before it expires; withdrawn a little after closing
  // (so a parent who is still typing their name can finish).
  const make = useCallback(async () => {
    try {
      const c = await createInvite(s.familyId, s.devices, 'parent', { ttl: 'short', auto: true });
      const old = codeRef.current;
      codeRef.current = c;
      setCode(c);
      setErr('');
      if (old) setTimeout(() => void cancelInvite(old.lookupId), 120_000);
    } catch (e) { setErr(errorText(e, t)); }
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void make();
    const id = setInterval(() => void make(), 8 * 60_000);
    return () => {
      clearInterval(id);
      const c = codeRef.current;
      if (c) setTimeout(() => void cancelInvite(c.lookupId), 120_000);
    };
  }, [make]);

  // A parent of another family scanned this screen: move into their family.
  useEffect(() => s.sig.on((m) => {
    if (m.t !== 'adopt-offer' || !codeRef.current || m.lookupId !== codeRef.current.lookupId) return;
    void (async () => {
      try {
        const inv = await openInvite(adoptionCode(codeRef.current!.code)); // checks the family's keys with the code
        setJoining(inv.info.inviterName);
        moving.now = true;
        disarm(); // the old family is going away
        await api.deleteFamily(); // this screen was alone in its own family
        await joinFamily(inv, s.me.device.name);
        await platform().kv.set('running', true);
        for (let i = 0; i < 60; i++) {
          await new Promise((r) => setTimeout(r, 1500));
          const me = await api.me().catch(() => null);
          if (me?.device.approved) break;
        }
        moving.now = false;
        await restartApp(); // opens everything again in the new family
      } catch (e) {
        moving.now = false;
        setJoining(null);
        setErr(t.baby.joinFailed(errorText(e, t)));
      }
    })();
  }), [s, engine]); // eslint-disable-line react-hooks/exhaustive-deps

  if (joining) {
    return (
      <View style={[styles.panel, styles.center]}>
        <Heading title={t.baby.joining(joining)} sub={t.baby.restarting} />
      </View>
    );
  }
  const modes: { value: PhoneMode; label: string }[] = [
    ...(engine.hasStage ? [{ value: 'play' as const, label: t.modes.play }] : []),
    { value: 'rest', label: t.modes.rest }, { value: 'sleep', label: t.modes.sleep },
  ];
  return (
    <View style={[styles.panel, { paddingTop: insets.top + 12 }]} accessibilityViewIsModal>
      <ScrollView contentContainerStyle={styles.panelBody}>
        <Text style={styles.panelName} numberOfLines={1}>{s.me.device.name}</Text>
        <Button title={t.baby.backToBaby} onPress={close} />

        <Card title={t.baby.watchFromPhone}>
          <Text style={styles.note}><Rich text={t.baby.scanIntro} /></Text>
          {code ? (
            <View style={styles.qr}>
              <QrCode text={`${SERVER_ORIGIN}/pair#${code.code}`} size={240} />
              <Text style={styles.note}><Rich text={t.baby.noCamera(SERVER_HOST)} /></Text>
              <Text style={styles.code}>{formatCode(code.code)}</Text>
            </View>
          ) : null}
          <ErrorText text={err} />
        </Card>

        <Card title={t.baby.parents}>
          {parents.length === 0 ? <Text style={styles.note}>{t.baby.noParent}</Text> : null}
          {parents.map((d) => (
            <View key={d.id} style={styles.parent}>
              <Text style={styles.parentName}>{d.name}</Text>
              <Text style={styles.note}>
                {engine.watching.includes(d.id) ? t.baby.watching : s.online.has(d.id) ? t.baby.connected : t.baby.offline}
              </Text>
            </View>
          ))}
        </Card>

        <Card title={t.baby.screen}>
          <Segmented value={engine.mode} options={modes} onChange={(m) => engine.setMode(m)} label={t.baby.modeAria} />
          <Text style={styles.note}>{t.hub.phoneBaby.scenesNote}</Text>
        </Card>

        <ListenCard engine={engine} />

        <Button title={t.baby.stop} variant="outline" onPress={stop} />
        <Disconnect s={s} />
      </ScrollView>
    </View>
  );
}

/** "Listen for crying": alerts on the parents' phones even when nobody watches. Off until turned on here. */
function ListenCard({ engine }: { engine: PhoneBaby }) {
  const t = useT();
  const f = useFormat();
  const L = t.hub.listen;
  const { on, limit, deaf } = engine.listening;
  const [offered, setOffered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api.features().then((x) => setOffered(x.push)).catch(() => {}); }, []);
  if (!offered && !on) return null;

  const test = async () => {
    setBusy(true); setSent(''); setError('');
    try {
      if ((await api.pushAlert()).sent) setSent(L.testSent); else setError(L.testNone);
    } catch (e) { setError(errorText(e, t)); }
    setBusy(false);
  };
  return (
    <Card title={L.title}>
      <Text style={styles.note}>{L.hint}</Text>
      <Segmented value={on ? 1 : 0} options={[{ value: 0, label: L.off }, { value: 1, label: L.on }]} onChange={(v) => engine.setListening(v === 1)} label={L.title} />
      {on ? (
        <>
          {deaf ? <ErrorText text={L.deaf} /> : null}
          <Text style={styles.note}>{L.limit}</Text>
          <Stepper value={limit} shown={f.digits(limit)} min={20} max={95} step={5} label={L.limit} onChange={(v) => engine.setListenLimit(v)} />
          <Button title={L.test} variant="outline" busy={busy} onPress={() => void test()} />
          <Notice text={sent} />
          <ErrorText text={error} />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
  dot: { position: 'absolute', start: 16, width: 12, height: 12, borderRadius: 6, backgroundColor: '#2e9d5b' },
  moonBox: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  moon: { width: 90, height: 90, borderRadius: 45, backgroundColor: '#f6e7b0', opacity: 0.35 },
  moonShade: { position: 'absolute', width: 80, height: 80, borderRadius: 40, backgroundColor: '#000', transform: [{ translateX: 22 }, { translateY: -14 }] },
  panel: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  center: { justifyContent: 'center', padding: 24 },
  panelBody: { gap: 14, padding: 20, paddingBottom: 40 },
  panelName: { fontSize: 24, fontWeight: '800', color: colors.text },
  qr: { alignItems: 'center', gap: 8 },
  code: { fontSize: 22, fontWeight: '800', letterSpacing: 2, color: colors.text, writingDirection: 'ltr' },
  parent: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  parentName: { fontSize: 16, fontWeight: '700', color: colors.text },
});
