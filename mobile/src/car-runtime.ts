// Car mode's two sides live here, not in screens: closing the app (swiping it away) removes every
// screen, but the connection, the camera and the service that keeps the phone running carry on.
// Screens only show and control them. Only one side runs at a time.
import { useSyncExternalStore } from 'react';
import { CarParent } from './car-parent';
import { CarSeat } from './car-seat';

type Note = { title: string; text: string };

let seat: CarSeat | null = null;
let parent: CarParent | null = null;
let version = 0;
const listeners = new Set<() => void>();

const changed = () => { version++; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** The running side of car mode, or neither. Re-renders the screen when it changes. */
export function useCar(): { seat: CarSeat | null; parent: CarParent | null } {
  useSyncExternalStore(subscribe, () => version);
  return { seat, parent };
}

/** Whether car mode is running (then it takes the whole screen: see the layouts of the other groups). */
export function useCarActive(): boolean {
  useSyncExternalStore(subscribe, () => version);
  return seat !== null || parent !== null;
}

/** Starts the car seat side. Throws if the camera or microphone is blocked. */
export async function startSeat(note: Note): Promise<void> {
  if (seat || parent) return;
  const s = new CarSeat(changed, note);
  seat = s;
  try {
    await s.begin();
  } catch (e) {
    seat = null;
    s.end();
    changed();
    throw e;
  }
  changed();
}

export function stopSeat(): void {
  const s = seat;
  seat = null;
  s?.end();
  changed();
}

/** Starts the parent's side from the car seat phone's code. Throws NoNetworkError, or Error('not-a-car-code'). */
export async function startParent(code: string, note: Note): Promise<void> {
  if (seat || parent) return;
  const p = new CarParent(changed, note);
  parent = p;
  try {
    await p.join(code);
  } catch (e) {
    parent = null;
    p.end();
    changed();
    throw e;
  }
  changed();
}

export function stopParent(): void {
  const p = parent;
  parent = null;
  p?.end();
  changed();
}
