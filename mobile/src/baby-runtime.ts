// The baby screen's engine lives here, not in a screen: closing the app (swiping it away) removes
// every screen, but the engine, its connection to the family and the service that keeps the phone
// running carry on. Screens only show and control it.
import { useSyncExternalStore } from 'react';
import type { Session } from '../../src/client/lib/session';
import { PhoneBaby } from './baby-engine';

let engine: PhoneBaby | null = null;
/** The family connection the engine uses. It must outlive the screens too (see session.tsx). */
let kept: Session | null = null;
let version = 0;
const listeners = new Set<() => void>();

const changed = () => { version++; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** The running baby screen, or null. Re-renders the screen when it changes. */
export function useBabyEngine(): PhoneBaby | null {
  useSyncExternalStore(subscribe, () => version);
  return engine;
}

export const babyEngine = (): PhoneBaby | null => engine;

/** The session that a running baby screen holds, so a screen that opens again uses it. */
export const keptSession = (): Session | null => kept;

export function isArmed(): boolean { return engine !== null; }

/** Starts the baby screen. Throws if the camera or microphone is blocked. */
export async function arm(session: Session, text: { title: string; text: string }): Promise<void> {
  if (engine) return;
  const e = new PhoneBaby(session, changed, text);
  engine = e;
  kept = session;
  try {
    await e.arm();
  } catch (err) {
    engine = null;
    kept = null;
    e.disarm();
    changed();
    throw err;
  }
  changed();
}

/** Stops the baby screen: the camera, the microphone and the service. */
export function disarm(): void {
  const e = engine;
  engine = null;
  const s = kept;
  kept = null;
  e?.disarm();
  // The screens close the session when they go away; if none is open, nobody else will.
  if (s && !screensOpen) s.close();
  changed();
}

let screensOpen = 0;
/** A screen that holds a session says so, so `disarm` knows whether to close it. */
export function screenOpened(): () => void {
  screensOpen++;
  return () => { screensOpen--; };
}
