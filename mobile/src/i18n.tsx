// Text in English and Persian, from the same files the web app uses (src/client/i18n), so both
// apps say the same thing and the type system keeps fa complete. The phone's language decides:
// Android and iOS let people choose a language for one app in the system settings.
import { useLocales } from 'expo-localization';
import { Fragment } from 'react';
import { Text, type TextProps } from 'react-native';
import { en, type Messages } from '../../src/client/i18n/en';
import { fa } from '../../src/client/i18n/fa';
import * as fmt from '../../src/client/i18n/format';
import type { Lang } from '../../src/client/i18n/format';

export function useLang(): Lang {
  const [locale] = useLocales();
  return locale?.languageCode === 'fa' ? 'fa' : 'en';
}

export function useT(): Messages {
  return useLang() === 'fa' ? fa : en;
}

/** Numbers, times and dates in the phone's language (Persian digits, for one). */
export function useFormat() {
  const lang = useLang();
  const t = useT();
  return {
    digits: (s: string | number) => fmt.digits(s, lang),
    clock: (sec: number) => fmt.clock(sec, lang),
    timeOfDay: (d: Date) => fmt.timeOfDay(d, lang),
    dateTime: (d: Date) => fmt.dateTime(d, lang),
    shortDate: (d: Date) => fmt.shortDate(d, lang),
    timeAgo: (ts: number | null) => fmt.timeAgo(ts, lang, t.time),
  };
}

/** Shows **this** in bold. */
export function Rich({ text, ...props }: { text: string } & TextProps) {
  return (
    <Text {...props}>
      {text.split('**').map((part, i) => (i % 2 ? <Text key={i} style={{ fontWeight: '700' }}>{part}</Text> : <Fragment key={i}>{part}</Fragment>))}
    </Text>
  );
}

/** A message for the person: the server's own messages in English, translated ones otherwise. */
export function errorText(e: unknown, t: Messages): string {
  if (!(e instanceof Error)) return t.errors.generic;
  const translated = t.errors.server[e.message];
  if (translated) return translated;
  return t.dir === 'ltr' ? e.message : t.errors.generic;
}
