import { api, ApiError } from './lib/api.js';
import { forgetDevice, loadIdentity } from './lib/identity.js';
import { Session } from './lib/session.js';
import { showBaby } from './views/baby.js';
import { showKeyLost, showOffline, showPair, showRemoved, showWaitingApproval, showWelcome } from './views/onboarding.js';
import { showAdd, showHome, showSettings } from './views/parent.js';
import { showWatch } from './views/watch.js';
import type { MeResponse } from '../shared/protocol.js';

async function boot(): Promise<void> {
  // A pairing link carries the invite code in the #fragment, which browsers never send to the server.
  if (location.pathname === '/pair') {
    const code = location.hash.slice(1);
    history.replaceState(null, '', '/pair'); // keep the code out of history
    let registered = false;
    try { registered = !!(await api.me()); } catch { /* not set up yet */ }
    showPair(undefined, code || undefined, registered);
    return;
  }

  if (sessionStorage.getItem('pkb.removed')) {
    sessionStorage.removeItem('pkb.removed');
    showRemoved();
    return;
  }

  let me: MeResponse | null = null;
  try {
    me = await api.me();
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 401)) { showOffline(() => void boot()); return; }
  }
  if (!me) { showWelcome(); return; }

  const identity = await loadIdentity();
  if (!identity || identity.id !== me.device.id) {
    showKeyLost(async () => {
      try { await api.remove(me!.device.id); } catch { /* may be the last parent; fall through */ }
      await forgetDevice();
      location.href = '/';
    });
    return;
  }
  if (!me.device.approved) { showWaitingApproval(); return; }

  const session = await Session.create(identity, me);
  // Removed by a parent: wipe keys and reload, which also guarantees the camera and microphone stop.
  session.onRemoved = () => {
    session.close();
    void forgetDevice().finally(() => {
      sessionStorage.setItem('pkb.removed', '1');
      location.replace('/');
    });
  };

  if (me.device.role === 'baby') { showBaby(session); return; }

  let cleanup: () => void = () => {};
  const route = () => {
    cleanup();
    const hash = location.hash.slice(1);
    if (hash.startsWith('watch/')) cleanup = showWatch(session, hash.slice(6));
    else if (hash === 'add-baby') cleanup = showAdd(session, 'baby');
    else if (hash === 'add-parent') cleanup = showAdd(session, 'parent');
    else if (hash === 'settings') cleanup = showSettings(session);
    else cleanup = showHome(session);
  };
  window.addEventListener('hashchange', route);
  route();
}

void boot();
