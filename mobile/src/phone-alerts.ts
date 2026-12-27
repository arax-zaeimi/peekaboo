// Alerts on a parent's phone while the app is closed: asks to show notifications and tells the
// server where Google delivers this phone's. A paired watch shows them like any other notification.
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from '../../src/client/lib/api';
import type { Session } from '../../src/client/lib/session';
import { useLang, useT } from './i18n';

// Show them while the app is open too: the parent may be on another screen of it.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Signs this phone up once the family has a baby screen, and again when the phone's token changes. */
export function usePhoneAlerts(session: Session | null): void {
  const lang = useLang();
  const channel = useT().hub.listen.title;
  const wanted = !!session && session.role === 'parent' && session.me.device.approved && session.devices.some((d) => d.role === 'baby');

  useEffect(() => {
    if (!wanted || Platform.OS !== 'android') return;
    const register = (token: unknown) => {
      if (typeof token === 'string') api.pushRegister(token, lang).catch((e: Error) => console.warn('Alerts are not set up:', e.message));
    };
    const sub = Notifications.addPushTokenListener((t) => register(t.data));
    (async () => {
      if (!(await api.features()).push) return;
      // "alerts" is the channel the server names (src/server/push.ts). It must exist before Android asks.
      await Notifications.setNotificationChannelAsync('alerts', {
        name: channel, importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 400, 200, 400],
      });
      if (!(await Notifications.requestPermissionsAsync()).granted) return;
      register((await Notifications.getDevicePushTokenAsync()).data);
    })().catch((e: Error) => console.warn('Alerts are not set up:', e.message));
    return () => sub.remove();
  }, [wanted, lang, channel]);
}
