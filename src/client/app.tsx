import { useEffect, useState } from 'react';
import type { MeResponse } from '../shared/protocol';
import { LanguagePicker } from './components/language';
import { needsLanguage, useT } from './i18n';
import { api, ApiError } from './lib/api';
import { forgetDevice, loadIdentity } from './lib/identity';
import { Session } from './lib/session';
import { BabyScreen } from './views/baby-screen';
import { Connect } from './views/connect';
import { KeyLost, Offline, Removed, Waiting } from './views/notices';
import { ParentApp } from './views/parent';
import { Welcome } from './views/welcome';

type Boot =
  | { k: 'language' }
  | { k: 'loading' }
  | { k: 'connect'; code?: string; me: MeResponse | null; session?: Session }
  | { k: 'welcome' }
  | { k: 'removed' }
  | { k: 'offline' }
  | { k: 'key-lost'; me: MeResponse }
  | { k: 'waiting'; me: MeResponse }
  | { k: 'ready'; session: Session };

/** Set while a baby screen moves into another family, so the old family's goodbye is not treated as removal. */
export const moving = { now: false };

async function start(): Promise<Boot> {
  // Invite links carry the code in the #fragment, which browsers never send to the server.
  const pairing = location.pathname === '/pair' || location.pathname === '/join';
  const code = pairing ? location.hash.slice(1) : undefined;
  if (pairing) history.replaceState(null, '', '/'); // keep the code out of the address bar and history

  if (sessionStorage.getItem('pkb.removed')) {
    sessionStorage.removeItem('pkb.removed');
    return { k: 'removed' };
  }

  let me: MeResponse | null = null;
  try {
    me = await api.me();
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 401)) return { k: 'offline' };
  }
  if (pairing && (!me || !me.device.approved)) return { k: 'connect', code, me };
  if (!me) return { k: 'welcome' };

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
  if (pairing) return { k: 'connect', code, me, session };
  return { k: 'ready', session };
}

export function App() {
  const t = useT();
  // A new device asks for its language first (an invite link's code waits in the address until then).
  const [state, setState] = useState<Boot>(() => (needsLanguage() ? { k: 'language' } : { k: 'loading' }));
  const boot = () => { setState({ k: 'loading' }); void start().then(setState); };
  useEffect(() => { if (state.k === 'loading') boot(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  switch (state.k) {
    case 'language': return <LanguagePicker onDone={boot} />;
    case 'loading': return <main className="boot"><div className="boot-spinner" aria-hidden /><p className="sr-only">{t.common.loading}</p></main>;
    case 'welcome': return <Welcome onDone={boot} />;
    case 'connect': return <Connect code={state.code} me={state.me} session={state.session} />;
    case 'removed': return <Removed />;
    case 'offline': return <Offline retry={boot} />;
    case 'waiting': return <Waiting me={state.me} />;
    case 'key-lost': return (
      <KeyLost onReset={async () => {
        // Remove the old record; if it was the family's only device, close the family instead.
        try { await api.remove(state.me.device.id); } catch { await api.deleteFamily().catch(() => {}); }
        await forgetDevice();
        location.href = '/';
      }} />
    );
    case 'ready': return state.session.me.device.role === 'baby' ? <BabyScreen session={state.session} /> : <ParentApp session={state.session} />;
  }
}
