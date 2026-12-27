// Keeps Peekaboo running when the app is closed (Android): a foreground service with a
// notification. Without it Android stops the camera, microphone and connections soon after
// the screen goes off or the app is swiped away.
import { requireNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

interface Native {
  start(kind: 'camera' | 'listen', title: string, text: string): void;
  stop(): void;
  startMeter(): boolean;
  takeLevel(): number;
  stopMeter(): void;
}

const native = Platform.OS === 'android' ? requireNativeModule<Native>('PeekabooKeepAlive') : null;
let running = false;

/** How loud the room is. Only numbers come out: no sound is kept (see SoundMeter.kt). */
export const soundMeter = {
  /** Opens the microphone if it is not open yet. False when it is blocked or taken. */
  start(): boolean { return native?.startMeter() ?? false; },
  /** The loudest moment since the last call (RMS, 0 to 1). Null when the microphone gave nothing. */
  take(): number | null {
    const level = native?.takeLevel() ?? -1;
    return level < 0 ? null : level;
  },
  stop(): void { native?.stopMeter(); },
};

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
