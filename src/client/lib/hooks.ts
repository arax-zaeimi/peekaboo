import { useEffect, useReducer, useRef, useState, type RefObject } from 'react';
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

/**
 * Keeps live videos playing. An iPhone pauses a video when it leaves the system's full-screen
 * player, and sometimes when the app comes back from the background; a monitor must never sit
 * there paused. If the browser refuses to play with sound, it plays muted and `soundBlocked` runs
 * (so the page can offer "tap for sound").
 */
export function useKeepPlaying(refs: RefObject<HTMLVideoElement | null>[], soundBlocked?: () => void): void {
  const blocked = useRef(soundBlocked);
  blocked.current = soundBlocked;
  const list = useRef(refs);
  list.current = refs;
  useEffect(() => {
    const resume = (v: HTMLVideoElement) => {
      if (!v.isConnected || !v.srcObject || !v.paused || document.visibilityState !== 'visible') return;
      v.play().catch(() => {
        if (v.muted) return;
        v.muted = true;
        blocked.current?.();
        v.play().catch(() => {});
      });
    };
    // iOS pauses just after the full-screen player closes: look again a moment later.
    const soon = (v: HTMLVideoElement) => { resume(v); setTimeout(() => resume(v), 400); };
    const ours = (t: EventTarget | null) => list.current.map((r) => r.current).find((v) => v && v === t) ?? null;
    // Media events don't bubble, but they can be caught on the way down.
    const onMedia = (e: Event) => { const v = ours(e.target); if (v) soon(v); };
    const all = () => list.current.forEach((r) => { if (r.current) soon(r.current); });
    const onVis = () => { if (document.visibilityState === 'visible') all(); };
    document.addEventListener('pause', onMedia, true);
    document.addEventListener('webkitendfullscreen', onMedia, true);
    document.addEventListener('fullscreenchange', all);
    document.addEventListener('webkitfullscreenchange', all);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('pause', onMedia, true);
      document.removeEventListener('webkitendfullscreen', onMedia, true);
      document.removeEventListener('fullscreenchange', all);
      document.removeEventListener('webkitfullscreenchange', all);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
}
