// The polyfills must run before anything that reads globalThis.crypto.
import './polyfills';
import { AppRegistry } from 'react-native';
import 'expo-router/entry';

// The keep-alive service (modules/keep-alive) runs this task for as long as it is on. It does
// nothing: React Native pauses its timers when no screen is open, unless a background task runs.
AppRegistry.registerHeadlessTask('PeekabooKeepAlive', () => () => new Promise<void>(() => {}));
