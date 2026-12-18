// Keeps Peekaboo running when the app is closed (Android): a foreground service with a
// notification. Without it Android stops the camera, microphone and connections soon after
// the screen goes off or the app is swiped away.
import { requireNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

interface Native {
  start(kind: 'camera' | 'listen', title: string, text: string): void;
  stop(): void;
}

const native = Platform.OS === 'android' ? requireNativeModule<Native>('PeekabooKeepAlive') : null;
let running = false;

export const keepAlive = {
  get running(): boolean { return running; },

  /**
   * `camera`: this phone sends camera and sound (the camera and microphone must already be
   * allowed). `listen`: this phone plays a baby's sound.
   */
  async start(kind: 'camera' | 'listen', title: string, text: string): Promise<void> {
    if (!native) return;
    // Android 13+ shows the notification only if allowed; the service runs either way.
    if (Number(Platform.Version) >= 33) await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => {});
    native.start(kind, title, text);
    running = true;
  },

  stop(): void {
    running = false;
    native?.stop();
  },
};
