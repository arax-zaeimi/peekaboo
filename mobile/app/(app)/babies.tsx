import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ageOf, isPet, type Baby } from '../../../src/shared/care';
import { api } from '../../../src/client/lib/api';
import { loadBabies, useBabies } from '../../../src/client/lib/care-store';
import { MemberForm } from '../../src/member-form';
import { confirm } from '../../src/confirm';
import { useFormat, useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, colors, ErrorText, Heading, LinkButton, Loading, Row, Screen } from '../../src/ui';

/** The family's babies: change one, add one, or delete one (never the last). */
export default function Babies() {
  const t = useT();
  const f = useFormat();
  const router = useRouter();
  const { babies } = useBabies();
  const [editing, setEditing] = useState<Baby | 'new' | null>(null);
  const { busy, error, run } = useSubmit();
  if (!babies) return <Loading />;

  const s = t.hub.settings;
  const save = async (profile: Parameters<typeof api.addBaby>[0]) => {
    if (editing === 'new') await api.addBaby(profile);
    else if (editing) await api.updateBaby(editing.id, profile);
    await loadBabies();
    setEditing(null);
  };
  const remove = async (b: Baby) => {
    const ok = await confirm({ title: s.deleteBabyTitle(b.name), body: s.deleteBabyBody, action: s.deleteBaby, cancel: t.common.cancel });
    if (!ok) return;
    await run(async () => {
      await api.deleteBaby(b.id);
      await loadBabies();
      setEditing(null);
    });
  };

  if (editing) {
    return (
      <Screen top>
        <LinkButton title={`‹ ${s.babies}`} onPress={() => setEditing(null)} />
        <Heading title={editing === 'new' ? s.addBaby : editing.name} />
        <MemberForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? undefined : editing} submitLabel={t.common.save} onSubmit={save} />
        {editing !== 'new' && babies.length > 1 ? (
          <>
            <ErrorText text={error} />
            <Button title={s.deleteBaby} variant="outline" busy={busy} onPress={() => void remove(editing)} />
          </>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={s.babies} sub={s.babiesBody} />
      <View style={styles.list}>
        {babies.map((b) => (
          <Row key={b.id} title={isPet(b) ? `🐾 ${b.name}` : b.name} sub={[isPet(b) ? t.hub.pets.species[b.pet?.species ?? 'other'] : '', isPet(b) ? b.pet?.breed : '', t.age(ageOf(b.birthDate).months), f.shortDate(new Date(`${b.birthDate}T12:00`))].filter(Boolean).join(' · ')} onPress={() => setEditing(b)} />
        ))}
      </View>
      <Button title={s.addBaby} onPress={() => setEditing('new')} />
      {babies.length === 0 ? <Text style={styles.empty}>{t.hub.nav.addBaby}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  empty: { color: colors.muted },
});
