import './lib/web-platform';
import { setNonce } from 'get-nonce';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { Toaster } from './components/toaster';
import { DirectionRoot } from './i18n';

// Dialogs add one small <style> element; the page's style nonce lets the strict CSP accept it.
const nonce = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content;
if (nonce && nonce !== '__STYLE_NONCE__') setNonce(nonce);

// Keeps a copy of the app on the device, so car mode opens without internet (see scripts/sw-template.js).
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <DirectionRoot>
      <App />
      <Toaster />
    </DirectionRoot>
  </StrictMode>,
);
