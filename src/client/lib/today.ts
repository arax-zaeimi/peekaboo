// What the Today screen shows about the last few days of records. Shared by the web and phone apps.
import { isTimed, type Entry, type EntryType } from '../../shared/care.js';

export const DAY = 86_400_000;

export function startOfDay(ts: number): number { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }

// Local days, so the step is right across daylight-saving changes.
export function dayBefore(ts: number): number { const d = new Date(ts); d.setDate(d.getDate() - 1); return d.getTime(); }
export function dayAfter(ts: number): number { const d = new Date(ts); d.setDate(d.getDate() + 1); return d.getTime(); }

export interface Snapshot {
  /** Timers that are still going (sleep, breastfeeding). */
  running: Entry[];
  runningSleep: Entry | undefined;
  lastFeed: Entry | undefined;
  lastDiaper: Entry | undefined;
  /** When the baby last woke up; null while asleep or when unknown. */
  awakeSince: number | null;
  /** Records from `today` on (the start of today), newest first. */
  todays: Entry[];
}

export function snapshot(list: Entry[], today: number): Snapshot {
  const running = list.filter((e) => e.end === null && isTimed(e.data));
  const runningSleep = running.find((e) => e.data.type === 'sleep');
  const lastOf = (type: EntryType, pred: (e: Entry) => boolean = () => true) => list.filter((e) => e.data.type === type && pred(e)).sort((a, b) => b.at - a.at)[0];
  const lastSleep = lastOf('sleep', (e) => e.end !== null);
  return {
    running, runningSleep,
    lastFeed: lastOf('feed'),
    lastDiaper: lastOf('diaper'),
    awakeSince: runningSleep ? null : lastSleep?.end ?? null,
    todays: list.filter((e) => e.at >= today).sort((a, b) => b.at - a.at),
  };
}
