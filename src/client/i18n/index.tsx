// Languages: English and Persian (Farsi). The choice is kept on this device only.
//
// Messages live in en.ts and fa.ts; fa is checked against en by the type system, so a
// missing translation fails the build. Text in **double stars** is shown bold (see <Rich>).
import { Direction } from 'radix-ui';
import { Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { prefs } from '@/lib/prefs';
import { en, type Messages } from './en';
import { fa } from './fa';
import * as fmt from './format';
import type { Lang } from './format';

export type { Lang } from './format';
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
// The formatting itself is in format.ts (also used by the phone app); these use the current language.
export const digits = (s: string | number, lang: Lang = current) => fmt.digits(s, lang);
export const clock = (sec: number, lang: Lang = current) => fmt.clock(sec, lang);
export const timeOfDay = (d: Date, lang: Lang = current) => fmt.timeOfDay(d, lang);
export const dateTime = (d: Date, lang: Lang = current) => fmt.dateTime(d, lang);
export const shortDate = (d: Date, lang: Lang = current) => fmt.shortDate(d, lang);
export const timeAgo = (ts: number | null, lang: Lang = current) => fmt.timeAgo(ts, lang, messages[lang].time);

export type { Messages };
