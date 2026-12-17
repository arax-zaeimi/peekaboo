// What the log form holds, and the record it makes. Shared by the web and phone apps.
import type { EntryData, EntryType, FeedKind, Side } from '../../shared/care.js';

export interface EntryForm {
  kind: FeedKind; side: Side; ml: string; milk: 'breast' | 'formula'; food: string;
  wet: boolean; dirty: boolean; weight: string; length: string; head: string; celsius: string;
  medName: string; dose: string; note: string; text: string;
}

export const EMPTY_FORM: EntryForm = {
  kind: 'breast', side: 'left', ml: '', milk: 'breast', food: '', wet: true, dirty: false,
  weight: '', length: '', head: '', celsius: '', medName: '', dose: '', note: '', text: '',
};

/** The form for a record being edited or a preset, with anything missing taken from the empty form. */
export function formFrom(data: Partial<Record<string, unknown>> | undefined): EntryForm {
  const d = data ?? {};
  const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
  return {
    kind: (d.kind as FeedKind) ?? 'breast', side: (d.side as Side) ?? 'left', ml: str(d.ml), milk: (d.milk as 'formula') ?? 'breast', food: str(d.food),
    wet: d.wet !== undefined ? !!d.wet : true, dirty: !!d.dirty,
    weight: str(d.weightKg), length: str(d.lengthCm), head: str(d.headCm), celsius: str(d.celsius),
    medName: str(d.name), dose: str(d.dose), note: str(d.note), text: str(d.text),
  };
}

/** A number typed by a person ("5,4" works too), or nothing. */
export function num(v: string): number | undefined {
  const x = Number(v.replace(',', '.'));
  return v.trim() && Number.isFinite(x) ? x : undefined;
}

/** The record for a type from the form; null when something needed is missing. */
export function buildEntry(type: EntryType, f: EntryForm): EntryData | null {
  const n = f.note.trim() || undefined;
  switch (type) {
    case 'feed':
      if (f.kind === 'breast') return { type, kind: 'breast', side: f.side, note: n };
      if (f.kind === 'bottle') { const v = num(f.ml); return v ? { type, kind: 'bottle', ml: Math.round(v), milk: f.milk, note: n } : null; }
      return { type, kind: 'solids', food: f.food.trim() || undefined, note: n };
    case 'pump': { const v = num(f.ml); return v ? { type, ml: Math.round(v), note: n } : null; }
    case 'sleep': return { type, note: n };
    case 'diaper': return f.wet || f.dirty ? { type, wet: f.wet, dirty: f.dirty, note: n } : null;
    case 'growth': {
      const g = { weightKg: num(f.weight), lengthCm: num(f.length), headCm: num(f.head) };
      return g.weightKg !== undefined || g.lengthCm !== undefined || g.headCm !== undefined ? { type, ...g, note: n } : null;
    }
    case 'temp': { const v = num(f.celsius); return v ? { type, celsius: Math.round(v * 10) / 10, note: n } : null; }
    case 'med': return f.medName.trim() ? { type, name: f.medName.trim(), dose: f.dose.trim() || undefined, note: n } : null;
    case 'note': return f.text.trim() ? { type, text: f.text.trim() } : null;
    default: return null;
  }
}

/** Sleep and breastfeeding are timed: they can start as a running timer. */
export function isTimedForm(type: EntryType, f: EntryForm): boolean {
  return type === 'sleep' || (type === 'feed' && f.kind === 'breast');
}
