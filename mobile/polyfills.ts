// Gives the shared code the browser globals it expects. Must be the first import in index.ts:
// shared/crypto.ts reads globalThis.crypto.subtle when it loads.
import { install } from 'react-native-quick-crypto';
import { registerGlobals } from 'react-native-webrtc';

install();
registerGlobals();
