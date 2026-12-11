import { getLang, t } from '@/i18n';

export { clock, timeAgo } from '@/i18n';

type Kind = keyof ReturnType<typeof t>['device']['kinds'];

export function deviceKind(): Kind {
  const ua = navigator.userAgent;
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ipad'
    : /iPhone/.test(ua) ? 'iphone'
      : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'androidPhone' : 'androidTablet')
        : /Windows/.test(ua) ? 'windows' : /Mac/.test(ua) ? 'mac' : 'other';
}

/** A first suggestion for a device's name, in the current language (people can change it). */
export function guessDeviceName(role: 'parent' | 'baby' | 'guest'): string {
  const m = t().device;
  return role === 'baby' ? m.babyDefault : m.mine(m.kinds[deviceKind()]);
}

/** A message for the person: the server's and the app's own errors, in the current language. */
export function errorText(e: unknown): string {
  const m = t().errors;
  if (!(e instanceof Error)) return m.generic;
  const translated = m.server[e.message];
  if (translated) return translated;
  return getLang() === 'en' ? e.message : m.generic;
}
