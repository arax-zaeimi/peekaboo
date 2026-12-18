import { Alert } from 'react-native';
import type { Messages } from '../../src/client/i18n/en';
import { signOut } from './auth';

/** Asks before something that can't be undone. Resolves true if the person agrees. */
export function confirm(o: { title: string; body: string; action: string; cancel: string; destructive?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(o.title, o.body, [
      { text: o.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: o.action, style: o.destructive === false ? 'default' : 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/** Signs out after asking. */
export async function signOutAsking(t: Messages): Promise<void> {
  const s = t.hub.settings;
  if (await confirm({ title: s.signOut, body: s.signOutBody, action: s.signOut, cancel: t.common.cancel, destructive: false })) await signOut();
}
