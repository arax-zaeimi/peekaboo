// The phone's two tokens (see "The phone app" in SECURITY.md): the device token, kept in the system
// keychain, and the short-lived sign-in ticket, kept in memory only.
import * as SecureStore from 'expo-secure-store';
import type { Grants } from '../../src/client/lib/platform';

const KEY = 'device-token';
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

let token: string | null = null;
let ticket: string | null = null;

export async function loadToken(): Promise<boolean> {
  token = await SecureStore.getItemAsync(KEY, OPTIONS);
  return token !== null;
}

export async function dropToken(): Promise<void> {
  token = null;
  ticket = null;
  await SecureStore.deleteItemAsync(KEY, OPTIONS);
}

/** The headers that mark a request as coming from the app and say who sent it. */
export function authHeaders(): Record<string, string> {
  return {
    'x-peekaboo-app': '1',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(ticket ? { 'x-peekaboo-ticket': ticket } : {}),
  };
}

/** The server handed us a ticket (password accepted) or a device token (sign-in completed). */
export function granted(g: Grants): void {
  if (g.ticket) ticket = g.ticket;
  if (g.token) {
    token = g.token;
    ticket = null; // a device token means the ticket was spent
    // Losing this write only means signing in again after a restart.
    void SecureStore.setItemAsync(KEY, g.token, OPTIONS).catch(() => {});
  }
}
