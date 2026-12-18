import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ageOf, isPet, type Baby, type EntryType } from '../../../src/shared/care';
import { deleteEntry, useBabies, useSaveEntry } from '../../../src/client/lib/care-store';
import { buildEntry, formFrom, num, type EntryForm } from '../../../src/client/lib/entry-form';
import { errorText, useT } from '../../src/i18n';
import { logTarget } from '../../src/editing';
import { PetLog } from '../../src/pet-log';
import { useSubmit } from '../../src/use-submit';
import { Button, Chip, ErrorText, Field, Heading, Loading, Screen } from '../../src/ui';
import { WhenField } from '../../src/when-field';

/** Types offered, in the order parents reach for them. */
const PICK: EntryType[] = ['feed', 'sleep', 'diaper', 'pump', 'growth', 'temp', 'med', 'note'];

/** Logging a record: pick what happened (unless it is already known), fill it in, save. Also edits and deletes. */
export default function Log() {
  const { baby } = useBabies();
  const target = logTarget();
  const [type, setType] = useState<EntryType | undefined>(target.type);
  if (!baby) return <Loading />;
  if (isPet(baby)) return <PetLog baby={baby} />;
  return type ? <Form key={type} baby={baby} type={type} /> : <Picker onPick={setType} />;
}

function Picker({ onPick }: { onPick: (t: EntryType) => void }) {
  const t = useT();
  const router = useRouter();
  return (
    <Screen top>
      <Heading title={t.hub.nav.log} />
      <View style={styles.chips}>{PICK.map((p) => <Chip key={p} title={t.hub.types[p]!} onPress={() => onPick(p)} />)}</View>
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
  const [form, setForm] = useState<EntryForm>(() => formFrom(entry?.data ?? preset));
  const [at, setAt] = useState(entry?.at ?? Date.now());
  const [end, setEnd] = useState<number | null>(entry ? entry.end : null);
  const [hasEnd, setHasEnd] = useState(entry ? entry.end !== null : false);
  const [missing, setMissing] = useState(false);
  const set = <K extends keyof EntryForm>(k: K, v: EntryForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const timed = type === 'sleep' || (type === 'feed' && form.kind === 'breast');
  const months = ageOf(baby.birthDate).exactMonths;
  const temp = num(form.celsius);
  const fever = type === 'temp' && temp !== undefined && temp >= 38;
  const title = t.hub.types[type]!;

  const submit = (asTimer = false) => run(async () => {
    const data = type === 'milestone' || type === 'vaccine' ? entry?.data ?? null : buildEntry(type, form);
    if (!data) { setMissing(true); return; }
    setMissing(false);
    const stillGoing = timed && (asTimer || !hasEnd);
    await save({ id: entry?.id, babyId: baby.id, at, end: timed ? (stillGoing ? null : end ?? Date.now()) : null, data });
    router.back();
  });

  const remove = () => Alert.alert(t.hub.log.deleteTitle, t.hub.log.deleteBody, [
    { text: t.common.cancel, style: 'cancel' },
    { text: t.hub.log.delete, style: 'destructive', onPress: () => void deleteEntry(entry!.id).then(() => router.back()).catch((e) => Alert.alert(errorText(e, t))) },
  ]);

  const choice = <T extends string>(value: T, options: { value: T; label: string }[], on: (v: T) => void) => (
    <View style={styles.chips}>{options.map((o) => <Chip key={o.value} title={o.label} on={value === o.value} onPress={() => on(o.value)} />)}</View>
  );

  return (
    <Screen top>
      <Heading title={entry ? t.hub.log.editTitle(title) : t.hub.log.title(title)} sub={baby.name} />

      {type === 'feed' ? choice(form.kind, [{ value: 'breast', label: t.hub.log.breast }, { value: 'bottle', label: t.hub.log.bottle }, { value: 'solids', label: t.hub.log.solids }], (v) => set('kind', v)) : null}
      {type === 'feed' && form.kind === 'breast' ? choice(form.side, [{ value: 'left', label: t.hub.log.left }, { value: 'right', label: t.hub.log.right }, { value: 'both', label: t.hub.log.both }], (v) => set('side', v)) : null}
      {(type === 'feed' && form.kind === 'bottle') || type === 'pump' ? (
        <View style={styles.group}>
          <Field label={t.hub.log.amount} value={form.ml} onChangeText={(v) => set('ml', v)} keyboardType="number-pad" placeholder="120" />
          {type === 'feed' ? choice(form.milk, [{ value: 'breast', label: t.hub.log.breastMilk }, { value: 'formula', label: t.hub.log.formula }], (v) => set('milk', v)) : null}
        </View>
      ) : null}
      {type === 'feed' && form.kind === 'solids' ? <Field label={t.hub.log.food} value={form.food} onChangeText={(v) => set('food', v)} placeholder={t.hub.log.foodPlaceholder} maxLength={80} /> : null}
      {type === 'diaper' ? (
        <View style={styles.chips}>
          <Chip title={`💧 ${t.hub.log.wet}`} on={form.wet} onPress={() => set('wet', !form.wet)} />
          <Chip title={`💩 ${t.hub.log.dirty}`} on={form.dirty} onPress={() => set('dirty', !form.dirty)} />
        </View>
      ) : null}
      {type === 'growth' ? (
        <View style={styles.group}>
          <Field label={t.hub.log.weight} value={form.weight} onChangeText={(v) => set('weight', v)} keyboardType="decimal-pad" placeholder="5.4" />
          <Field label={t.hub.log.length} value={form.length} onChangeText={(v) => set('length', v)} keyboardType="decimal-pad" placeholder="58" />
          <Field label={t.hub.log.head} value={form.head} onChangeText={(v) => set('head', v)} keyboardType="decimal-pad" placeholder="39" />
        </View>
      ) : null}
      {type === 'temp' ? (
        <View style={styles.group}>
          <Field label={t.hub.log.celsius} value={form.celsius} onChangeText={(v) => set('celsius', v)} keyboardType="decimal-pad" placeholder="37.2" />
          {fever ? <ErrorText text={months < 3 ? t.hub.log.feverInfant : t.hub.log.fever} /> : null}
        </View>
      ) : null}
      {type === 'med' ? (
        <View style={styles.group}>
          <Field label={t.hub.log.medName} value={form.medName} onChangeText={(v) => set('medName', v)} placeholder={t.hub.log.medPlaceholder} maxLength={60} />
          <Field label={t.hub.log.dose} value={form.dose} onChangeText={(v) => set('dose', v)} placeholder={t.hub.log.dosePlaceholder} maxLength={40} />
        </View>
      ) : null}
      {type === 'note' ? <Field label={t.hub.log.text} value={form.text} onChangeText={(v) => set('text', v)} multiline numberOfLines={4} maxLength={1000} style={styles.multiline} /> : null}

      <WhenField label={timed ? t.hub.log.start : t.hub.log.when} value={at} onChange={setAt} />
      {timed && hasEnd && end !== null ? <WhenField label={t.hub.log.end} value={end} onChange={setEnd} /> : null}
      {timed && entry ? (
        <Chip title={t.hub.log.stillGoing} on={!hasEnd} onPress={() => { setHasEnd(!hasEnd); setEnd(hasEnd ? null : Math.max(at, Date.now())); }} />
      ) : null}

      {type !== 'note' ? <Field label={t.hub.log.note} value={form.note} onChangeText={(v) => set('note', v)} maxLength={300} /> : null}

      {missing ? <ErrorText text={t.errors.generic} /> : null}
      <ErrorText text={error} />

      {timed && !entry && !hasEnd ? (
        <>
          <Button title={t.hub.log.startTimer} busy={busy} onPress={() => void submit(true)} />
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
  group: { gap: 12 },
  multiline: { minHeight: 100, textAlignVertical: 'top' },
});
