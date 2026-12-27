// The signed-in family on this phone: who it is, its family devices and the live connection.
// The same Session the web app uses; it lives as long as the signed-in screens.
import { createContext, useContext, useEffect, useReducer, useState, type ReactNode } from 'react';
import { api } from '../../src/client/lib/api';
import { forgetDevice, loadIdentity } from '../../src/client/lib/identity';
import { Session } from '../../src/client/lib/session';
import { sessionEnded } from './auth';
import { disarm, keptSession, screenOpened } from './baby-runtime';
import { moving } from './moving';
import { errorText, useT } from './i18n';
import { usePhoneAlerts } from './phone-alerts';
import { Button, ErrorText, Loading, Screen } from './ui';

const SessionContext = createContext<Session | null>(null);

/** Opens the session for the signed-in screens, and ends this sign-in if the server or the family says so. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [attempt, again] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    let opened: Session | undefined;
    let dead = false;
    const closed = screenOpened();
    setError('');
    (async () => {
      // A baby screen that is still running (the app was only closed) keeps its connection: use it.
      const running = keptSession();
      if (running) { opened = running; setSession(running); return; }
      const [identity, me] = await Promise.all([loadIdentity(), api.me()]);
      // The key is gone (for example, restored from a backup onto a new phone): signing in again brings a fresh one.
      if (!identity || identity.id !== me.device.id) { await sessionEnded(); return; }
      const s = await Session.create(identity, me);
      if (dead) { s.close(); return; }
      s.onSignedOut = () => { if (!moving.now) { disarm(); void sessionEnded(); } };
      // Removed by another parent: forget the keys too, so nothing of the family stays on this phone.
      s.onRemoved = () => { if (!moving.now) { disarm(); void forgetDevice().then(sessionEnded); } };
      opened = s;
      setSession(s);
    })().catch((e) => { if (!dead) setError(errorText(e, t)); });
    return () => {
      dead = true;
      closed();
      if (opened && opened !== keptSession()) opened.close(); // a running baby screen keeps it
      setSession(null);
    };
  }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (session) return <SessionContext.Provider value={session}><PhoneAlerts />{children}</SessionContext.Provider>;
  if (error) {
    return (
      <Screen>
        <ErrorText text={error} />
        <Button title={t.notices.tryAgain} onPress={again} />
      </Screen>
    );
  }
  return <Loading />;
}

function PhoneAlerts() {
  usePhoneAlerts(useSession());
  return null;
}

/** The session, re-rendering the screen when the family or who is online changes. */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession is used outside the signed-in screens.');
  const [, update] = useReducer((n: number) => n + 1, 0);
  useEffect(() => session.subscribe(update), [session]);
  return session;
}
