// Logging for a pet: pick what happened (unless it is already known), fill in the form that type needs, save. Also edits and deletes.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { isTimed, type Baby, type EntryType } from '../../src/shared/care';
import { deleteEntry, useSaveEntry } from '../../src/client/lib/care-store';
import { buildPetEntry, petFields, petFormFrom, PET_PICK_TYPES, type FormValues } from '../../src/client/lib/pet-form';
import { logTarget } from './editing';
import { FormFields } from './fields';
import { errorText, useT } from './i18n';
import { useSubmit } from './use-submit';
import { Button, Chip, ErrorText, Heading, Screen } from './ui';
import { WhenField } from './when-field';

export function PetLog({ baby }: { baby: Baby }) {
  const target = logTarget();
  const [type, setType] = useState<EntryType | undefined>(target.type);
  return type ? <Form key={type} baby={baby} type={type} /> : <Picker onPick={setType} />;
}

function Picker({ onPick }: { onPick: (t: EntryType) => void }) {
  const t = useT();
  const router = useRouter();
  return (
    <Screen top>
      <Heading title={t.hub.nav.log} />
      <View style={styles.chips}>{PET_PICK_TYPES.map((p) => <Chip key={p} title={t.hub.types[p]!} onPress={() => onPick(p)} />)}</View>
      <Button title={t.common.cancel} variant="outline" onPress={() => router.back()} />
    </Screen>
  );
}

function Form({ baby, type }: { baby: Baby; type: EntryType }) {
  const t = useT();
  const router = useRouter();
  const save = useSaveEntry();
  const { entry, preset } = logTarget();
  const { busy, error, run } = useSubmit();
  const species = baby.pet?.species ?? 'other';
  const [v, setV] = useState<FormValues>(() => petFormFrom(type, (entry?.data ?? preset) as never));
  const [at, setAt] = useState(entry?.at ?? Date.now());
  const [end, setEnd] = useState<number | null>(entry ? entry.end : null);
  const [hasEnd, setHasEnd] = useState(entry ? entry.end !== null : false);
  const [missing, setMissing] = useState(false);

  const timed = isTimed({ type } as never);
  const plan = (entry?.data as { plan?: string } | undefined)?.plan;
  const title = t.hub.types[type]!;

  const submit = (asTimer = false) => run(async () => {
    const data = buildPetEntry(type, v, plan);
    if (!data) { setMissing(true); return; }
    setMissing(false);
    const running = timed && (asTimer || !hasEnd);
    await save({ id: entry?.id, babyId: baby.id, at, end: timed ? (running ? null : end ?? Date.now()) : null, data });
    router.back();
  });

  const remove = () => Alert.alert(t.hub.log.deleteTitle, t.hub.log.deleteBody, [
    { text: t.common.cancel, style: 'cancel' },
    { text: t.hub.log.delete, style: 'destructive', onPress: () => void deleteEntry(entry!.id).then(() => router.back()).catch((e) => Alert.alert(errorText(e, t))) },
  ]);

  return (
    <Screen top>
      <Heading title={entry ? t.hub.log.editTitle(title) : t.hub.log.title(title)} sub={baby.name} />
      <FormFields fields={petFields(type, v, t, species)} values={v} onChange={(id, value) => setV((x) => ({ ...x, [id]: value }))} />

      <WhenField label={timed ? t.hub.log.start : t.hub.log.when} value={at} onChange={setAt} />
      {timed && hasEnd && end !== null ? <WhenField label={t.hub.log.end} value={end} onChange={setEnd} /> : null}
      {timed && entry ? (
        <Chip title={t.hub.log.stillGoing} on={!hasEnd} onPress={() => { setHasEnd(!hasEnd); setEnd(hasEnd ? null : Math.max(at, Date.now())); }} />
      ) : null}

      {missing ? <ErrorText text={t.errors.generic} /> : null}
      <ErrorText text={error} />

      {timed && !entry && !hasEnd ? (
        <>
          <Button title={t.hub.pets.log.startWalk} busy={busy} onPress={() => void submit(true)} />
          <Button title={`${t.hub.log.end}…`} variant="outline" onPress={() => { setHasEnd(true); setEnd(Date.now()); }} />
        </>
      ) : (
        <Button title={busy ? t.hub.log.saving : t.hub.log.save} busy={busy} onPress={() => void submit()} />
      )}
      {entry ? <Button title={t.hub.log.delete} variant="outline" onPress={remove} /> : null}
      <Button title={t.common.cancel} variant="outline" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
