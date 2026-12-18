// Whether this phone is signed in, and the steps of signing in.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import type { BabyProfile } from '../../src/shared/care';
import { api, ApiError } from '../../src/client/lib/api';
import { createFamily } from '../../src/client/lib/identity';
import { completeSignIn } from '../../src/client/lib/sign-in';
import type { Messages } from '../../src/client/i18n/en';
import { dropToken, loadToken } from './tokens';

/** `offline`: signed in before, but the server can't be reached right now. */
type Status = 'loading' | 'out' | 'in' | 'offline';
interface State {
  status: Status;
  /** A phone is either a parent's (signed in with an account) or a baby screen (no account). */
  role: 'parent' | 'baby';
  /** Shown once after sign-up or recovery, before the next step. */
  recoveryCode: string | null;
}

let state: State = { status: 'loading', role: 'parent', recoveryCode: null };
const listeners = new Set<() => void>();

function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useAuth = (): State => useSyncExternalStore(subscribe, () => state, () => state);

/** On a Wi-Fi with no internet (a car's hotspot) a request can hang: after this the app says it is offline, and car mode is one tap away. */
const SERVER_WAIT_MS = 8000;

/** Opens the app: signed in if the saved token still works. */
export async function start(): Promise<void> {
  set({ status: 'loading' });
  if (!(await loadToken())) { set({ status: 'out' }); return; }
  try {
    const me = await Promise.race([api.me(), new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), SERVER_WAIT_MS))]);
    set({ status: 'in', role: me.device.role === 'baby' ? 'baby' : 'parent' });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { await dropToken(); set({ status: 'out' }); }
    else set({ status: 'offline' });
  }
}

/** The server ended this sign-in (expired, or signed out from another device). */
export async function sessionEnded(): Promise<void> {
  await dropToken();
  set({ status: 'out' });
}

export async function signOut(): Promise<void> {
  try { await api.logout(); } catch { /* the token is dropped here either way */ }
  await sessionEnded();
}

export const showRecoveryCode = (code: string | null): void => set({ recoveryCode: code });

/** A first suggestion for this phone's name; the family sees it. */
function deviceName(t: Messages): string {
  const kinds = t.device.kinds;
  const kind = Platform.OS === 'ios' ? (Platform.isPad ? kinds.ipad : kinds.iphone) : kinds.androidPhone;
  return t.device.mine(kind);
}

/** After the password (and two-step code): what comes next, from what the server says about the ticket. */
export async function nextStep(t: Messages): Promise<'two-step' | 'baby' | 'done'> {
  const ticket = await api.ticket();
  if (ticket.twoStep) return 'two-step';
  if (!ticket.hasFamily) return 'baby';
  await finish(t);
  return 'done';
}

/** Makes this phone a baby screen in a family of its own. Parents join it by scanning its code. */
export async function becomeBabyScreen(name: string): Promise<void> {
  await createFamily(name, 'baby');
  set({ status: 'in', role: 'baby' });
}

/** Gives this phone its device token. `baby` is needed only when the account has no family yet. */
export async function finish(t: Messages, baby?: BabyProfile): Promise<void> {
  await completeSignIn(deviceName(t), baby);
  set({ status: 'in', role: 'parent' });
}
