// Draws the form fields that src/client/lib/pet-form.ts describes: choices, tick lists, numbers, text, yes/no and dates.
// The web app draws the same descriptions, so a pet's record is asked for the same way everywhere.
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { FieldDef, FormValues } from '../../src/client/lib/pet-form';
import { useT } from './i18n';
import { Chip, colors, Field, Segmented } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (iso: string) => (iso ? new Date(`${iso}T12:00:00`) : new Date());

/** A day (YYYY-MM-DD), which may be left empty. Any day, including ones to come (a next shot, a follow-up). */
export function DateField({ label, help, value, onChange, past }: { label: string; help?: string; value: string; onChange: (iso: string) => void; past?: boolean }) {
  const t = useT();
  const max = past ? new Date() : undefined;
  const open = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'android') DateTimePickerAndroid.open({ value: dateOf(value), mode: 'date', maximumDate: max, onValueChange: (_e, d) => onChange(isoDate(d)) });
  };
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.dateRow}>
        {Platform.OS === 'ios' ? (
          <DateTimePicker value={dateOf(value)} mode="date" display="compact" maximumDate={max} onValueChange={(_e, d) => onChange(isoDate(d))} />
        ) : (
          <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={label} style={styles.dateButton}>
            <Text style={[styles.dateText, !value && { color: colors.muted }]}>{value || 'YYYY-MM-DD'}</Text>
          </Pressable>
        )}
        {value ? <Chip title={t.hub.pets.form.clear} onPress={() => onChange('')} /> : null}
      </View>
      {help ? <Text style={styles.help}>{help}</Text> : null}
    </View>
  );
}

export function FormFields({ fields, values, onChange }: { fields: FieldDef[]; values: FormValues; onChange: (id: string, value: string | boolean | string[]) => void }) {
  const text = (id: string) => String(values[id] ?? '');
  return (
    <>
      {fields.map((f) => {
        switch (f.kind) {
          case 'choice':
            return (
              <View key={f.id} style={styles.group}>
                <Text style={styles.label}>{f.label}</Text>
                <Segmented label={f.label} value={text(f.id)} onChange={(v) => onChange(f.id, v)} options={f.options} />
              </View>
            );
          case 'multi': {
            const on = Array.isArray(values[f.id]) ? (values[f.id] as string[]) : [];
            return (
              <View key={f.id} style={styles.group}>
                <Text style={styles.label}>{f.label}</Text>
                <View style={styles.chips}>
                  {f.options.map((o) => (
                    <Chip key={o.value} title={o.label} on={on.includes(o.value)} onPress={() => onChange(f.id, on.includes(o.value) ? on.filter((x) => x !== o.value) : [...on, o.value])} />
                  ))}
                </View>
              </View>
            );
          }
          case 'bool':
            return <Chip key={f.id} title={f.label} on={!!values[f.id]} onPress={() => onChange(f.id, !values[f.id])} />;
          case 'number':
            return (
              <Field key={f.id} label={f.unit ? `${f.label} (${f.unit})` : f.label} help={f.help} value={text(f.id)} onChangeText={(v) => onChange(f.id, v)} keyboardType="decimal-pad" placeholder={f.placeholder} />
            );
          case 'text':
            return (
              <Field key={f.id} label={f.label} help={f.help} value={text(f.id)} onChangeText={(v) => onChange(f.id, v)} maxLength={f.max} placeholder={f.placeholder}
                multiline={f.multiline} numberOfLines={f.multiline ? 4 : 1} style={f.multiline ? styles.multiline : undefined} />
            );
          case 'date':
            return <DateField key={f.id} label={f.label} help={f.help} value={text(f.id)} onChange={(v) => onChange(f.id, v)} />;
        }
      })}
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  help: { fontSize: 13, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  dateButton: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, minWidth: 160 },
  dateText: { fontSize: 17, color: colors.text, textAlign: 'left' },
  multiline: { minHeight: 100, textAlignVertical: 'top' },
});
