// Languages: English and Persian (Farsi). The choice is kept on this device only.
//
// Messages live in en.ts and fa.ts; fa is checked against en by the type system, so a
// missing translation fails the build. Text in **double stars** is shown bold (see <Rich>).
import { Direction } from 'radix-ui';
import { Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { prefs } from '@/lib/prefs';
import { en, type Messages } from './en';
import { fa } from './fa';

export type Lang = 'en' | 'fa';
export const LANGUAGES: { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'fa', name: 'فارسی' },
];

const messages: Record<Lang, Messages> = { en, fa };
const listeners = new Set<() => void>();

function initial(): Lang {
  const saved = prefs.get<Lang | null>('lang', null);
  if (saved === 'en' || saved === 'fa') return saved;
  return /^fa\b/i.test(navigator.language) ? 'fa' : 'en';
}

let current: Lang = initial();
apply();

function apply(): void {
  document.documentElement.lang = current;
  document.documentElement.dir = current === 'fa' ? 'rtl' : 'ltr';
}

/** True until the person has picked a language on this device. */
export function needsLanguage(): boolean {
  const saved = prefs.get<string | null>('lang', null);
  return saved !== 'en' && saved !== 'fa';
}

export function getLang(): Lang { return current; }

export function setLang(l: Lang): void {
  prefs.set('lang', l);
  current = l;
  apply();
  listeners.forEach((f) => f());
}

/** Messages for the current language, for code outside React components (toasts, notifications). */
export function t(): Messages { return messages[current]; }

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** The current language; components re-render when it changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

/** Messages for the current language; components re-render when it changes. */
export function useT(): Messages {
  return messages[useLang()];
}

/** Keeps Radix components (sliders, toggles, menus) in the page's reading direction. */
export function DirectionRoot({ children }: { children: ReactNode }) {
  const lang = useLang();
  return <Direction.Provider dir={lang === 'fa' ? 'rtl' : 'ltr'}>{children}</Direction.Provider>;
}

/** Renders a message, showing **this** in bold. */
export function Rich({ text, strongClass = 'text-foreground' }: { text: string; strongClass?: string }) {
  const parts = text.split('**');
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i} className={strongClass}>{p}</strong> : <Fragment key={i}>{p}</Fragment>))}</>;
}

// ---------- numbers, times and dates ----------
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Writes the digits in a string in the current language's digits. */
export function digits(s: string | number, lang: Lang = current): string {
  const text = String(s);
  return lang === 'fa' ? text.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]!) : text;
}

/** m:ss or h:mm:ss. */
export function clock(sec: number, lang: Lang = current): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const text = h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
  return digits(text, lang);
}

const locale = (lang: Lang) => (lang === 'fa' ? 'fa-IR' : undefined);

export function timeOfDay(d: Date, lang: Lang = current): string {
  return d.toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit' });
}

/** Date and time. In Persian this uses the Persian (solar) calendar, as people in Iran expect. */
export function dateTime(d: Date, lang: Lang = current): string {
  return d.toLocaleString(locale(lang));
}

export function shortDate(d: Date, lang: Lang = current): string {
  return d.toLocaleDateString(locale(lang), { dateStyle: 'medium' });
}

export function timeAgo(ts: number | null, lang: Lang = current): string {
  const m = messages[lang].time;
  if (!ts) return m.never;
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return m.justNow;
  if (s < 3600) return m.minutesAgo(Math.round(s / 60));
  if (s < 86400) return m.hoursAgo(Math.round(s / 3600));
  return shortDate(new Date(ts), lang);
}

export type { Messages };
