import { useEffect, useReducer, useState } from 'react';
import type { Session } from './session';

/** Re-renders whenever the session's devices, presence or connection change. */
export function useSession(s: Session): Session {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => s.subscribe(bump), [s]);
  return s;
}

/** The part of the address after #, kept in step with navigation. */
export function useHash(): string {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

/** A value that ticks every `ms`, for countdowns. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
