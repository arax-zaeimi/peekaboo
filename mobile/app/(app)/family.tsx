import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FamilySettings, GuestMinutes, SessionDays } from '../../../src/shared/protocol';
import { api } from '../../../src/client/lib/api';
import { resetCare } from '../../../src/client/lib/care-store';
import { forgetDevice, type FamilyDevice } from '../../../src/client/lib/identity';
import type { Session } from '../../../src/client/lib/session';
import { sessionEnded } from '../../src/auth';
import { confirm } from '../../src/confirm';
import { useFormat, useT } from '../../src/i18n';
import { useSession } from '../../src/session';
import { useSubmit } from '../../src/use-submit';
import { Button, Card, colors, ErrorText, Field, Heading, LinkButton, Notice, Screen, Segmented } from '../../src/ui';

const DAYS: SessionDays[] = [1, 7, 30, 90];
const GUEST: GuestMinutes[] = [15, 60, 480, 1440];

/** Family & security: who is signed in, how long sign-ins last, the baby screens, and deleting everything. */
export default function Family() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const me = session.me.device.id;
  const parents = session.devices
    .filter((d) => d.role === 'parent')
    .sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : (b.lastSeen ?? 0) - (a.lastSeen ?? 0)));
  const guests = session.devices.filter((d) => d.role === 'guest');
  const screens = session.devices.filter((d) => d.role === 'baby');
  const s = t.hub.settings;

  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={s.family} sub={s.sessionsBody} />
      <View style={styles.group}>
        <Text style={styles.title}>{s.sessions}</Text>
        {[...parents, ...guests].map((d) => <DeviceRow key={d.id} session={session} d={d} />)}
        <EndOthers session={session} />
      </View>
      <Lengths session={session} />
      <View style={styles.group}>
        <Text style={styles.title}>{s.screens}</Text>
        {screens.length ? screens.map((d) => <DeviceRow key={d.id} session={session} d={d} />) : <Text style={styles.body}>{t.hub.monitor.addScreenBody}</Text>}
        <Button title={s.addScreen} variant="outline" onPress={() => router.push('/connect')} />
      </View>
      <DeleteFamily />
    </Screen>
  );
}

function DeviceRow({ session, d }: { session: Session; d: FamilyDevice }) {
  const t = useT();
  const f = useFormat();
  const { busy, error, run } = useSubmit();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const isMe = d.id === session.me.device.id;
  const online = isMe || session.online.has(d.id);
  const signedOut = d.role === 'parent' && d.expiresAt !== null && d.expiresAt < Date.now();
  const s = t.hub.settings;

  const rename = () => run(async () => {
    await api.rename(d.id, name.trim());
    await session.refresh();
    setEditing(false);
  });
  const end = async () => {
    const ok = await confirm({
      title: d.role === 'parent' ? s.endTitle(d.name) : s.removeTitle(d.name),
      body: d.role === 'parent' ? s.endBody : s.removeBody,
      action: d.role === 'parent' ? s.end : s.remove,
      cancel: t.common.cancel,
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      if (d.role === 'baby') await api.remove(d.id);
      else if (d.role === 'guest') await api.revokeShare(d.id);
      else await api.signOutDevice(d.id);
      await session.refresh();
    });
  };

  const meta = [
    d.role === 'guest' ? s.guests : d.role === 'baby' ? t.settings.roleBaby : d.accountName ?? s.noAccount,
    d.agent,
    isMe ? s.thisDevice : online ? s.activeNow : s.lastActive(f.timeAgo(d.lastSeen)),
    d.expiresAt && !signedOut ? s.expires(f.shortDate(new Date(d.expiresAt))) : null,
    !d.trusted && d.role !== 'guest' ? t.settings.notVerified : null,
  ].filter(Boolean).join(' · ');

  return (
    <View style={[styles.device, signedOut && styles.faded]}>
      <View style={styles.top}>
        <View style={[styles.dot, online && !signedOut && styles.on]} />
        <View style={styles.info}>
          <Text style={styles.name}>{d.name}</Text>
          <Text style={styles.meta}>{meta}</Text>
        </View>
      </View>
      {editing ? (
        <>
          <Field label={t.common.newName} value={name} onChangeText={setName} maxLength={40} autoFocus />
          <Button title={t.common.save} busy={busy} disabled={!name.trim() || name.trim() === d.name} onPress={rename} />
          <LinkButton title={t.common.cancel} onPress={() => { setEditing(false); setName(d.name); }} />
        </>
      ) : (
        <View style={styles.actions}>
          {d.role !== 'guest' ? <LinkButton title={t.common.rename} onPress={() => setEditing(true)} /> : null}
          {!isMe && !signedOut ? <LinkButton danger title={d.role === 'parent' ? s.end : s.remove} onPress={() => void end()} /> : null}
        </View>
      )}
      <ErrorText text={error} />
    </View>
  );
}

function EndOthers({ session }: { session: Session }) {
  const t = useT();
  const { busy, error, run } = useSubmit();
  const [note, setNote] = useState('');
  const s = t.hub.settings;
  const go = async () => {
    const ok = await confirm({ title: s.endOthersTitle, body: s.endOthersBody, action: s.endOthers, cancel: t.common.cancel, destructive: true });
    if (!ok) return;
    await run(async () => {
      const r = await api.endOthers();
      setNote(s.endedN(r.ended));
      await session.refresh();
    });
  };
  return (
    <>
      <Button title={s.endOthers} variant="outline" busy={busy} onPress={() => void go()} />
      <ErrorText text={error} />
      <Notice text={note} />
    </>
  );
}

/** How long a sign-in lasts, and how long a shared view lasts by default. Each change saves at once. */
function Lengths({ session }: { session: Session }) {
  const t = useT();
  const f = useFormat();
  const { error, run } = useSubmit();
  const settings = session.me.settings;
  const [saved, setSaved] = useState(false);
  if (!settings) return null;
  const s = t.hub.settings;
  const save = (patch: Partial<FamilySettings>) => run(async () => {
    await api.saveSettings({ ...settings, ...patch });
    await session.refresh();
    setSaved(true);
  });
  return (
    <Card>
      <Text style={styles.label}>{s.sessionLength}</Text>
      <Text style={styles.body}>{s.sessionLengthHelp}</Text>
      <Segmented label={s.sessionLength} value={settings.sessionDays} onChange={(v) => { setSaved(false); void save({ sessionDays: v }); }}
        options={DAYS.map((d) => ({ value: d, label: f.digits(s.days[d]!) }))} />
      <Text style={styles.label}>{s.guestDefault}</Text>
      <Segmented label={s.guestDefault} value={settings.guestMinutes} onChange={(v) => { setSaved(false); void save({ guestMinutes: v }); }}
        options={GUEST.map((m) => ({ value: m, label: f.digits(t.hub.monitor.minutes[m]!) }))} />
      <ErrorText text={error} />
      <Notice text={saved ? s.saved : ''} />
    </Card>
  );
}

function DeleteFamily() {
  const t = useT();
  const { busy, error, run } = useSubmit();
  const s = t.hub.settings;
  const go = async () => {
    const ok = await confirm({ title: s.deleteFamilyTitle, body: s.deleteFamilyBody, action: s.deleteFamilyAction, cancel: t.common.cancel, destructive: true });
    if (!ok) return;
    await run(async () => {
      await api.deleteFamily();
      await forgetDevice();
      resetCare();
      await sessionEnded();
    });
  };
  return (
    <View style={styles.group}>
      <Button title={s.deleteFamily} variant="outline" busy={busy} onPress={() => void go()} />
      <ErrorText text={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, lineHeight: 21, color: colors.muted },
  device: { gap: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14 },
  faded: { opacity: 0.6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  info: { flex: 1, gap: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.border },
  on: { backgroundColor: '#2e9d5b' },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  actions: { flexDirection: 'row', gap: 16 },
});
