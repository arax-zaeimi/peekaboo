// A baby's name, birth date, sex and province: used for the first baby and for editing or adding one later.
import { Picker } from '@react-native-picker/picker';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { PROVINCES, type BabyProfile, type Province, type Sex } from '../../src/shared/care';
import { PROVINCE_NAMES } from '../../src/shared/care-content';
import { useLang, useT } from './i18n';
import { useSubmit } from './use-submit';
import { Button, colors, ErrorText, Field } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (iso: string) => new Date(`${iso}T12:00:00`);

export function BabyForm({ initial, submitLabel, onSubmit }: { initial?: BabyProfile; submitLabel: string; onSubmit: (baby: BabyProfile) => Promise<void> }) {
  const t = useT();
  const a = t.hub.auth;
  const lang = useLang();
  const { busy, error, run } = useSubmit();
  const [name, setName] = useState(initial?.name ?? '');
  const [born, setBorn] = useState<Date | null>(initial ? dateOf(initial.birthDate) : null);
  const [sex, setSex] = useState<Sex | null>(initial?.sex ?? null);
  const [province, setProvince] = useState<Province | ''>(initial?.province ?? '');
  const [missing, setMissing] = useState(false);
  const today = new Date();
  const earliest = new Date(2015, 0, 1);

  const pickDate = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: born ?? today, mode: 'date', maximumDate: today, minimumDate: earliest, onValueChange: (_e, d) => setBorn(d) });
    }
  };

  const submit = () => run(async () => {
    if (!name.trim() || !born) { setMissing(true); return; }
    setMissing(false);
    await onSubmit({ name: name.trim(), birthDate: isoDate(born), sex, province: province || null });
  });

  const sexes: { value: Sex | null; label: string }[] = [
    { value: 'girl', label: a.girl }, { value: 'boy', label: a.boy }, { value: null, label: a.notSay },
  ];

  return (
    <>
      <Field label={a.babyName} value={name} onChangeText={setName} maxLength={40} autoCorrect={false} />

      <View style={styles.group}>
        <Text style={styles.label}>{a.birthDate}</Text>
        {Platform.OS === 'ios' ? (
          <View style={styles.iosDate}>
            <DateTimePicker value={born ?? today} mode="date" display="compact" maximumDate={today} minimumDate={earliest} onValueChange={(_e, d) => setBorn(d)} />
          </View>
        ) : (
          <Pressable onPress={pickDate} accessibilityRole="button" style={styles.dateButton}>
            <Text style={[styles.dateText, !born && { color: colors.muted }]}>{born ? isoDate(born) : 'YYYY-MM-DD'}</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.group}>
        <Text style={styles.label}>{a.sex}</Text>
        <View style={styles.segmented}>
          {sexes.map((s) => (
            <Pressable key={s.label} onPress={() => setSex(s.value)} accessibilityRole="radio" accessibilityState={{ selected: sex === s.value }} style={[styles.segment, sex === s.value && styles.segmentOn]}>
              <Text style={[styles.segmentText, sex === s.value && { color: colors.onPrimary }]}>{s.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.help}>{a.sexHelp}</Text>
      </View>

      <View style={styles.group}>
        <Text style={styles.label}>{a.province}</Text>
        <View style={styles.picker}>
          <Picker selectedValue={province} onValueChange={(v) => setProvince(v as Province | '')} accessibilityLabel={a.province}>
            <Picker.Item label={a.noProvince} value="" />
            {PROVINCES.map((p) => <Picker.Item key={p} label={PROVINCE_NAMES[p][lang]} value={p} />)}
          </Picker>
        </View>
        <Text style={styles.help}>{a.provinceHelp}</Text>
      </View>

      <ErrorText text={missing ? `${a.babyName} / ${a.birthDate}` : error} />
      <Button title={submitLabel} busy={busy} onPress={submit} />
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  help: { fontSize: 13, color: colors.muted },
  dateButton: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14 },
  dateText: { fontSize: 17, color: colors.text, textAlign: 'left' },
  iosDate: { alignItems: 'flex-start' },
  segmented: { flexDirection: 'row', gap: 8 },
  segment: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  segmentText: { fontSize: 16, fontWeight: '600', color: colors.text },
  picker: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12 },
});
