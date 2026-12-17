// Numbers, times and dates in English or Persian. Pure functions, shared by the web and the phone app.
import type { Messages } from './en';

export type Lang = 'en' | 'fa';

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Writes the digits in a string in the current language's digits. */
export function digits(s: string | number, lang: Lang): string {
  const text = String(s);
  return lang === 'fa' ? text.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]!) : text;
}

/** m:ss or h:mm:ss. */
export function clock(sec: number, lang: Lang): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const text = h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
  return digits(text, lang);
}

const locale = (lang: Lang) => (lang === 'fa' ? 'fa-IR' : undefined);

export function timeOfDay(d: Date, lang: Lang): string {
  return d.toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit' });
}

/** Date and time. In Persian this uses the Persian (solar) calendar, as people in Iran expect. */
export function dateTime(d: Date, lang: Lang): string {
  return d.toLocaleString(locale(lang));
}

export function shortDate(d: Date, lang: Lang): string {
  return d.toLocaleDateString(locale(lang), { dateStyle: 'medium' });
}

export function timeAgo(ts: number | null, lang: Lang, m: Messages['time']): string {
  if (!ts) return m.never;
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return m.justNow;
  if (s < 3600) return m.minutesAgo(Math.round(s / 60));
  if (s < 86400) return m.hoursAgo(Math.round(s / 3600));
  return shortDate(new Date(ts), lang);
}

