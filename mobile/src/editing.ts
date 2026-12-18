// The record the log screen is about. A screen sets it, then opens /log (a route carries only text, and a record is more than that).
import type { useRouter } from 'expo-router';
import type { Entry, EntryData, EntryType } from '../../src/shared/care';
import type { Plan } from '../../src/shared/pets';

export interface LogTarget { type?: EntryType; entry?: Entry; preset?: Partial<EntryData> }

let target: LogTarget = {};

export function openLog(router: ReturnType<typeof useRouter>, t: LogTarget = {}): void {
  target = t;
  router.push('/log');
}

export function logTarget(): LogTarget { return target; }

/** The repeating care (a medicine, flea and tick, grooming) the plan screen is about; none means a new one. */
let plan: Plan | undefined;

export function openPlan(router: ReturnType<typeof useRouter>, p?: Plan): void {
  plan = p;
  router.push('/plan');
}

export function planTarget(): Plan | undefined { return plan; }
