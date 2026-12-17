// What differs between the web app and the phone app. Each app registers its own once, before
// anything else runs (web: web-platform.ts, phone: mobile/src/platform.ts). The shared code in
// identity.ts, api.ts and sign-in.ts asks for it here.
import type { DeviceKey } from '../../shared/crypto.js';

/** Small values that survive a restart: pinned keys, invite codes. */
export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  clear(): Promise<void>;
}

/** What the server hands an app in a response body (a browser gets cookies instead). */
export interface Grants { token?: string; ticket?: string }

export interface Platform {
  kv: KV;
  /** This device's signing key. `make` does not save it; `save` replaces any key saved before. */
  keys: { load(): Promise<DeviceKey | null>; make(): Promise<DeviceKey>; save(key: DeviceKey): Promise<void> };
  /** Forgets the preferences kept next to the keys (language, layout). */
  clearPrefs(): void;
  server: {
    /** Where the API is: '' for the web app (same site), the full address for the phone app. */
    url: string;
    /** Extra headers on every request: the app's header and its tokens. */
    headers(): Record<string, string>;
    /** Called with the tokens in a successful response, if there are any. */
    granted(g: Grants): void;
    /** Opens the live connection to the relay (the phone adds its token as a header). */
    socket(): WebSocket;
  };
  /** Calls `fn` when the app comes back in front or the network returns. Returns the way to stop listening. */
  onWake(fn: () => void): () => void;
  /** Calls `fn` when the app goes away (the page is closed, the phone app goes to the background). Returns the way to stop listening. */
  onHide(fn: () => void): () => void;
}

let current: Platform | null = null;

export function setPlatform(p: Platform): void { current = p; }

export function platform(): Platform {
  if (!current) throw new Error('No platform registered.');
  return current;
}
