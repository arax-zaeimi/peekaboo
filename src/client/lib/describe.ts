// One line describing a record, in the language of `t`. Shared by the web and phone apps.
import type { Entry, Side } from '../../shared/care.js';
import type { Messages } from '../i18n/en.js';

export function sideName(t: Messages, s: Side): string { return t.hub.log[s]; }

/** `digits` writes numbers in the language's digits (Persian ones, for example). */
export function describeEntry(e: Entry, t: Messages, digits: (s: string | number) => string): string {
  const d = e.data, L = t.hub.log.describe;
  switch (d.type) {
    case 'feed':
      if (d.kind === 'breast') return L.breast(sideName(t, d.side));
      if (d.kind === 'bottle') return L.bottle(d.ml, (d.milk === 'formula' ? t.hub.log.formula : t.hub.log.breastMilk).toLowerCase());
      return L.solids(d.food);
    case 'pump': return L.pump(d.ml);
    case 'sleep': return L.sleep;
    case 'diaper': return L.diaper(d.wet, d.dirty);
    case 'growth': {
      const parts: string[] = [];
      const u = t.hub.growth.unit;
      if (d.weightKg !== undefined) parts.push(`${d.weightKg} ${u.weight}`);
      if (d.lengthCm !== undefined) parts.push(`${d.lengthCm} ${u.length}`);
      if (d.headCm !== undefined) parts.push(`${t.hub.growth.head} ${d.headCm} ${u.head}`);
      return digits(L.growth(parts));
    }
    case 'temp': return L.temp(d.celsius);
    case 'med': return L.med(d.name, d.dose);
    case 'milestone': return t.hub.types.milestone!;
    case 'vaccine': return t.hub.types.vaccine!;
    case 'note': return d.text;
  }
}
