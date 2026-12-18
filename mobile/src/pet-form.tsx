// A pet's profile: the basics, then what a sitter or an emergency vet needs.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BabyProfile, Sex } from '../../src/shared/care';
import { SPECIES, type Contact, type Species } from '../../src/shared/pets';
import { DateField } from './fields';
import { useT } from './i18n';
import { useSubmit } from './use-submit';
import { Button, Chip, colors, ErrorText, Field, Segmented } from './ui';

/** A name and a phone number, either of which may be left out. A phone number alone is listed under `label`. */
const contact = (name: string, phone: string, label: string): Contact | undefined =>
  (name.trim() || phone.trim() ? { name: name.trim() || label, phone: phone.trim() || undefined } : undefined);

export function PetForm({ initial, submitLabel, onSubmit }: { initial?: BabyProfile; submitLabel: string; onSubmit: (p: BabyProfile) => Promise<void> }) {
  const t = useT();
  const P = t.hub.pets, F = P.form;
  const info = initial?.pet;
  const { busy, error, run } = useSubmit();
  const [name, setName] = useState(initial?.name ?? '');
  const [species, setSpecies] = useState<Species>(info?.species ?? 'dog');
  const [breed, setBreed] = useState(info?.breed ?? '');
  const [birthDate, setBirthDate] = useState(initial?.birthDate ?? '');
  const [approx, setApprox] = useState(initial?.birthApprox ?? false);
  const [sex, setSex] = useState<Sex | 'none'>(initial ? initial.sex ?? 'none' : 'none');
  const [fixed, setFixed] = useState(info?.fixed ?? false);
  const [chip, setChip] = useState(info?.microchip ?? '');
  const [vetName, setVetName] = useState(info?.vet?.name ?? '');
  const [vetPhone, setVetPhone] = useState(info?.vet?.phone ?? '');
  const [erName, setErName] = useState(info?.emergencyVet?.name ?? '');
  const [erPhone, setErPhone] = useState(info?.emergencyVet?.phone ?? '');
  const [health, setHealth] = useState(info?.health ?? '');
  const [routine, setRoutine] = useState(info?.routine ?? '');
  const [sitter, setSitter] = useState(info?.sitter ?? '');
  const [missing, setMissing] = useState(false);

  const submit = () => run(async () => {
    if (!name.trim() || !birthDate) { setMissing(true); return; }
    setMissing(false);
    await onSubmit({
      name: name.trim(), birthDate, sex: sex === 'none' ? null : sex, province: null, kind: 'pet', birthApprox: approx || undefined,
      pet: {
        species, breed: breed.trim() || undefined, fixed: fixed || undefined, microchip: chip.trim() || undefined,
        vet: contact(vetName, vetPhone, F.vetName), emergencyVet: contact(erName, erPhone, F.emergencyName),
        health: health.trim() || undefined, routine: routine.trim() || undefined, sitter: sitter.trim() || undefined,
      },
    });
  });

  const area = { multiline: true, numberOfLines: 3, maxLength: 1000, style: styles.area } as const;
  return (
    <>
      <Field label={F.name} value={name} onChangeText={setName} maxLength={40} autoCorrect={false} />
      <View style={styles.group}>
        <Text style={styles.label}>{F.species}</Text>
        <Segmented label={F.species} value={species} onChange={setSpecies} options={SPECIES.map((s) => ({ value: s, label: P.species[s]! }))} />
      </View>
      <Field label={F.breed} help={F.breedHelp} value={breed} onChangeText={setBreed} maxLength={60} />
      <DateField label={F.birth} help={approx ? F.approxHelp : undefined} value={birthDate} onChange={setBirthDate} past />
      <Chip title={F.approx} on={approx} onPress={() => setApprox(!approx)} />
      <View style={styles.group}>
        <Text style={styles.label}>{F.sex}</Text>
        <Segmented label={F.sex} value={sex} onChange={setSex} options={[{ value: 'girl', label: F.female }, { value: 'boy', label: F.male }, { value: 'none', label: F.notSay }]} />
      </View>
      <Chip title={F.fixed} on={fixed} onPress={() => setFixed(!fixed)} />
      <Field label={F.microchip} value={chip} onChangeText={setChip} maxLength={20} keyboardType="number-pad" />

      <View style={styles.group}>
        <Text style={styles.title}>{F.details}</Text>
        <Text style={styles.help}>{F.detailsHelp}</Text>
      </View>
      <Field label={F.vetName} value={vetName} onChangeText={setVetName} maxLength={60} />
      <Field label={`${F.vetName} · ${F.phone}`} value={vetPhone} onChangeText={setVetPhone} maxLength={30} keyboardType="phone-pad" />
      <Field label={F.emergencyName} value={erName} onChangeText={setErName} maxLength={60} />
      <Field label={`${F.emergencyName} · ${F.phone}`} value={erPhone} onChangeText={setErPhone} maxLength={30} keyboardType="phone-pad" />
      <Field label={F.health} value={health} onChangeText={setHealth} placeholder={F.healthPlaceholder} {...area} />
      <Field label={F.routine} value={routine} onChangeText={setRoutine} placeholder={F.routinePlaceholder} {...area} />
      <Field label={F.sitter} value={sitter} onChangeText={setSitter} placeholder={F.sitterPlaceholder} {...area} />

      <ErrorText text={missing ? `${F.name} / ${F.birth}` : error} />
      <Button title={submitLabel} busy={busy} onPress={submit} />
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  help: { fontSize: 13, color: colors.muted },
  area: { minHeight: 84, textAlignVertical: 'top' },
});
