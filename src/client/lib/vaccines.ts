// A baby's vaccine visits by province, with what is due, overdue, given or coming up.
import { dateAtMonths, type Baby, type Entry } from '../../shared/care.js';
import { VACCINE_SCHEDULE, visitKey, type VaccineVisit } from '../../shared/care-content.js';

export type VisitStatus = 'given' | 'overdue' | 'due' | 'upcoming';
export interface PlannedVisit extends VaccineVisit { key: string; date: Date; status: VisitStatus; given?: Entry }

const DAY = 86_400_000;

/** Due from the visit's date for 4 weeks, then overdue. Coming up before that. */
export function vaccinePlan(baby: Baby, given: Entry[], now = Date.now()): PlannedVisit[] {
  if (!baby.province) return [];
  const byKey = new Map(given.filter((e) => e.data.type === 'vaccine').map((e) => [(e.data as { key: string }).key, e]));
  return VACCINE_SCHEDULE[baby.province].map((v) => {
    const key = visitKey(baby.province!, v.months);
    const date = dateAtMonths(baby.birthDate, v.months);
    const g = byKey.get(key);
    const status: VisitStatus = g ? 'given' : now >= date.getTime() + 28 * DAY ? 'overdue' : now >= date.getTime() - 7 * DAY ? 'due' : 'upcoming';
    return { ...v, key, date, status, given: g };
  });
}

/** The first visit that still needs doing. */
export function nextVisit(plan: PlannedVisit[]): PlannedVisit | undefined {
  return plan.find((v) => v.status !== 'given');
}

// ---------- calendar file (.ics) ----------
const icsDate = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
/** RFC 5545 text: escape backslash, semicolon, comma and newlines; fold is unnecessary for short lines. */
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/**
 * All-day events for the coming visits, each with a reminder a week before.
 * Made on this device and saved to the person's own calendar: nothing is sent anywhere.
 */
export function vaccineCalendar(plan: PlannedVisit[], title: string, body: (v: PlannedVisit) => string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Peekaboo//Vaccines//EN', 'CALSCALE:GREGORIAN'];
  for (const v of plan) {
    if (v.status === 'given') continue;
    const day = v.date.getTime() < now.getTime() ? now : v.date;
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${v.key.replace(':', '-')}-${icsDate(v.date)}@peekaboo`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(day)}`,
      `DTEND;VALUE=DATE:${icsDate(next)}`,
      `SUMMARY:${icsText(title)}`,
      `DESCRIPTION:${icsText(body(v))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'TRIGGER:-P7D', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function download(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
