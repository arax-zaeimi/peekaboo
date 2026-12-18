import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFormat, useT } from './i18n';
import { Chip, colors } from './ui';

/** A date and time, with quick "now / 15 min ago" choices. Never later than now. */
export function WhenField({ label, value, onChange }: { label: string; value: number; onChange: (ts: number) => void }) {
  const t = useT();
  const f = useFormat();
  const ago = (min: number) => onChange(Date.now() - min * 60_000);
  const clamp = (d: Date) => onChange(Math.min(d.getTime(), Date.now()));

  // Android shows one picker at a time: the date, then the time.
  const openAndroid = () => {
    Keyboard.dismiss();
    DateTimePickerAndroid.open({
      value: new Date(value), mode: 'date', maximumDate: new Date(),
      onValueChange: (_e, day) => {
        const picked = new Date(value);
        picked.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
        DateTimePickerAndroid.open({ value: picked, mode: 'time', is24Hour: true, onValueChange: (_e2, time) => clamp(time) });
      },
    });
  };

  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      {Platform.OS === 'ios' ? (
        <View style={styles.ios}>
          <DateTimePicker value={new Date(value)} mode="datetime" display="compact" maximumDate={new Date()} onValueChange={(_e, d) => clamp(d)} />
        </View>
      ) : (
        <Pressable onPress={openAndroid} accessibilityRole="button" style={styles.button}>
          <Text style={styles.text}>{f.dateTime(new Date(value))}</Text>
        </Pressable>
      )}
      <View style={styles.chips}>
        {[0, 15, 30, 60].map((m) => <Chip key={m} title={m === 0 ? t.hub.log.now : f.digits(t.hub.log.minutesAgo(m))} onPress={() => ago(m)} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  ios: { alignItems: 'flex-start' },
  button: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  text: { fontSize: 17, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
