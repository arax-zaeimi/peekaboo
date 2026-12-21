// The page the phone app shows in its WebView (built into mobile/src/baby-stage-page.ts by
// scripts/build-stage.mjs). The app sends commands in with `window.__stage` and gets the state back
// through ReactNativeWebView.postMessage.
import type { BabyCommand, Mode } from '../../shared/protocol.js';
import { Stage, type StageState } from './stage.js';

type In =
  | { k: 'init'; months: number; limitMin: number; mode: Mode }
  | { k: 'cmd'; cmd: BabyCommand }
  | { k: 'hush'; on: boolean }
  | { k: 'showing'; on: boolean };
export type StageOut = { k: 'ready' } | { k: 'state'; state: StageState } | { k: 'error'; text: string };

const bridge = (window as unknown as { ReactNativeWebView?: { postMessage(s: string): void } }).ReactNativeWebView;
const post = (m: StageOut) => bridge?.postMessage(JSON.stringify(m));

const stage = new Stage(document.getElementById('c') as HTMLCanvasElement, (state) => post({ k: 'state', state }));
stage.start();

(window as unknown as { __stage: (m: In) => void }).__stage = (m) => {
  try {
    if (m.k === 'init') stage.configure(m);
    else if (m.k === 'cmd') stage.command(m.cmd);
    else if (m.k === 'hush') stage.hush(m.on);
    else if (m.k === 'showing') stage.setShowing(m.on);
  } catch (e) { post({ k: 'error', text: (e as Error).message }); }
};
window.addEventListener('error', (e) => post({ k: 'error', text: e.message }));
post({ k: 'ready' });
