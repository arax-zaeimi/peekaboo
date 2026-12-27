import { lazy, Suspense, useEffect, useState } from 'react';
import type { MeResponse, ServerFeatures } from '../shared/protocol';
import { LanguagePicker } from './components/language';
import { toast } from './components/toaster';
import { needsLanguage, t as msg, useT } from './i18n';
import { api, ApiError } from './lib/api';
import { resetCare } from './lib/care-store';
import { forgetDevice, loadIdentity } from './lib/identity';
import { Session } from './lib/session';
import { AuthFlow, type AuthStep } from './views/auth';
import { BabyScreen } from './views/baby-screen';
import { Connect } from './views/connect';
import { KeyLost, Offline, Removed, Waiting } from './views/notices';
import { ParentApp } from './views/shell';
import { BabySetup } from './views/welcome';

const GuestApp = lazy(() => import('./views/guest').then((m) => ({ default: m.GuestApp })));
const AdminApp = lazy(() => import('./views/admin').then((m) => ({ default: m.AdminApp })));
const CarMode = lazy(() => import('./views/car').then((m) => ({ default: m.CarMode })));

type Boot =
  | { k: 'language' }
  | { k: 'loading' }
  | { k: 'guest'; d: string }
  | { k: 'car'; code?: string }
  | { k: 'admin' }
  | { k: 'auth'; initial: AuthStep; notice?: string; features: ServerFeatures }
  | { k: 'baby-setup'; features: ServerFeatures }
  | { k: 'connect'; code?: string; me: MeResponse | null; session?: Session; back?: () => void }
  | { k: 'removed' }
  | { k: 'offline' }
  | { k: 'key-lost'; me: MeResponse }
  | { k: 'waiting'; me: MeResponse }
  | { k: 'ready'; session: Session };

/** Set while a baby screen moves into another family, so the old family's goodbye is not treated as removal. */
export const moving = { now: false };

const NO_FEATURES: ServerFeatures = { google: false, ai: false, aiProvider: null, push: false };

async function start(): Promise<Boot> {
  // A guest link carries its secret in the #fragment, which browsers never send to the server.
  // It stays in the address bar, so reloading or "Open in browser" from a chat app still works;
  // the link is already in the guest's messages, and it ends at its time or when revoked.
  if (location.pathname === '/guest') return { k: 'guest', d: location.hash.slice(1) };
  // The operator's admin page signs in like the app does: the server decides who may use it.
  if (location.pathname === '/admin') return { k: 'admin' };
  // Car mode needs no account and no server, so it starts before anything is asked of the server.
  if (location.pathname === '/car') return { k: 'car', code: location.hash.slice(1) || undefined };
  // Invite links carry the code in the #fragment too.
  const pairing = location.pathname === '/pair' || location.pathname === '/join';
  const code = pairing ? location.hash.slice(1) : undefined;
  if (pairing) history.replaceState(null, '', '/');

  // Results of a Google round trip or a sign-out arrive in the query; read them once, then tidy the address.
  const q = new URLSearchParams(location.search);
  const authResult = q.get('auth');
  const googleResult = q.get('google');
  const signedOut = q.has('signedout');
  if (location.search) history.replaceState(null, '', '/' + location.hash);
  if (googleResult) setTimeout(() => toast(msg().hub.auth.googleResult[googleResult] ?? msg().errors.generic, googleResult === 'linked' ? 'success' : 'error'), 300);

  if (sessionStorage.getItem('pkb.removed')) {
    sessionStorage.removeItem('pkb.removed');
    return { k: 'removed' };
  }

  let me: MeResponse | null = null;
  try {
    // On a hotspot without internet a request can hang for a long time: give up after a while,
    // so the offline screen (with its way into car mode) shows instead of a spinner.
    me = await Promise.race([api.me(), new Promise<never>((_, no) => setTimeout(() => no(new ApiError(0, 'timeout')), 12_000))]);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 401)) return { k: 'offline' };
  }
  // A guest link opened earlier on this browser is not a sign-in to the app.
  if (me?.device.role === 'guest') me = null;
  if (pairing && (!me || !me.device.approved)) return { k: 'connect', code, me };

  if (!me) {
    const features = await api.features().catch(() => NO_FEATURES);
    // A sign-in that got as far as the password (or Google) continues where it stopped.
    const ticket = await api.ticket().catch(() => null);
    if (ticket) return { k: 'auth', initial: 'finishing', features };
    const notice = authResult && authResult !== 'google' ? msg().hub.auth.googleResult[authResult] : signedOut ? msg().hub.auth.signedOut : undefined;
    return { k: 'auth', initial: signedOut || (authResult && authResult !== 'google') ? 'signin' : 'welcome', notice, features };
  }

  const identity = await loadIdentity();
  if (!identity || identity.id !== me.device.id) return { k: 'key-lost', me };
  if (!me.device.approved) return { k: 'waiting', me };

  const session = await Session.create(identity, me);
  // Removed by a parent: wipe keys and reload, which also guarantees the camera and microphone stop.
  session.onRemoved = () => {
    if (moving.now) return;
    session.close();
    void forgetDevice().finally(() => {
      sessionStorage.setItem('pkb.removed', '1');
      location.replace('/');
    });
  };
  // Signed out (time's up, or from another device): keep the keys, so signing in again reconnects.
  session.onSignedOut = () => {
    session.close();
    resetCare();
    location.replace('/?signedout');
  };
  if (pairing) return { k: 'connect', code, me, session };
  return { k: 'ready', session };
}

export function App() {
  const t = useT();
  // A new device asks for its language first (an invite link's code waits in the address until then).
  const [state, setState] = useState<Boot>(() => (needsLanguage() && location.pathname !== '/guest' && location.pathname !== '/admin' ? { k: 'language' } : { k: 'loading' }));
  const boot = () => { setState({ k: 'loading' }); void start().then(setState); };
  useEffect(() => { if (state.k === 'loading') boot(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  switch (state.k) {
    case 'language': return <LanguagePicker onDone={boot} />;
    case 'loading': return <main className="boot"><div className="boot-spinner" aria-hidden /><p className="sr-only">{t.common.loading}</p></main>;
    case 'guest': return <Suspense fallback={<main className="boot"><div className="boot-spinner" aria-hidden /></main>}><GuestApp d={state.d} /></Suspense>;
    case 'admin': return <Suspense fallback={<main className="boot"><div className="boot-spinner" aria-hidden /></main>}><AdminApp /></Suspense>;
    case 'car': return <Suspense fallback={<main className="boot"><div className="boot-spinner" aria-hidden /></main>}><CarMode code={state.code} /></Suspense>;
    case 'auth':
      return (
        <AuthFlow
          initial={state.initial} notice={state.notice} google={state.features.google}
          onBabyScreen={() => setState({ k: 'baby-setup', features: state.features })}
          onJoin={() => setState({ k: 'connect', me: null, back: () => setState({ ...state, initial: 'welcome' }) })}
        />
      );
    case 'baby-setup': return <BabySetup back={() => setState({ k: 'auth', initial: 'welcome', features: state.features })} onDone={boot} />;
    case 'connect': return <Connect code={state.code} me={state.me} session={state.session} back={state.back} />;
    case 'removed': return <Removed />;
    case 'offline': return <Offline retry={boot} />;
    case 'waiting': return <Waiting me={state.me} />;
    case 'key-lost': return (
      <KeyLost signIn={state.me.device.role === 'parent' && !!state.me.account} onReset={async () => {
        const me = state.me;
        // A parent with an account signs out and back in: the account brings a fresh key.
        if (me.device.role === 'parent' && me.account) {
          await api.logout().catch(() => {});
          await forgetDevice();
          location.href = '/?signedout';
          return;
        }
        // Otherwise remove the old record; if it was the family's only device, close the family instead.
        try { await api.remove(me.device.id); } catch { await api.deleteFamily().catch(() => {}); }
        await forgetDevice();
        location.href = '/';
      }} />
    );
    case 'ready': return state.session.me.device.role === 'baby' ? <BabyScreen session={state.session} /> : <ParentApp session={state.session} />;
  }
}
