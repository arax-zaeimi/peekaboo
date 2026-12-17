// The record the log screen is about. A screen sets it, then opens /log (a route carries only text, and a record is more than that).
import type { useRouter } from 'expo-router';
import type { Entry, EntryData, EntryType } from '../../src/shared/care';

export interface LogTarget { type?: EntryType; entry?: Entry; preset?: Partial<EntryData> }

let target: LogTarget = {};

export function openLog(router: ReturnType<typeof useRouter>, t: LogTarget = {}): void {
  target = t;
  router.push('/log');
}

export function logTarget(): LogTarget { return target; }
