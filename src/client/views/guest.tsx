// A shared live view: someone without an account watches until the link ends or is revoked.
// The link's secret stays in the address bar and in this tab (sessionStorage), so a reload keeps working.
import { ArrowLeftIcon, ClockIcon, Link2OffIcon, TabletIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/logo';
import { Centered } from '@/components/page';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/device';
import { useNow, useSession } from '@/lib/hooks';
import { openGuestLink } from '@/lib/identity';
import { Session } from '@/lib/session';
import type { GuestPermission } from '../../shared/protocol';
import { Watch } from './watch';

type State =
  | { k: 'opening' }
  | { k: 'bad'; error: string }
  | { k: 'already' }
  | { k: 'ended' }
  | { k: 'ready'; session: Session; label: string; endsAt: number; allow: GuestPermission[] };

const KEY = 'pkb.guest';

export function GuestApp({ d }: { d: string }) {
  const t = useT();
  const [state, setState] = useState<State>({ k: 'opening' });

  useEffect(() => {
    let session: Session | null = null;
    let dead = false;
    void (async () => {
      const secret = d || sessionStorage.getItem(KEY) || '';
      // A device that is part of a family keeps its own sign-in: shared views open elsewhere.
      const mine = await api.me().catch(() => null);
      if (mine && mine.device.role !== 'guest') { setState({ k: 'already' }); return; }
      try {
        const { identity, info } = await openGuestLink(secret);
        sessionStorage.setItem(KEY, secret);
        const me = await api.me();
        session = await Session.create(identity, me, info.roster);
        const end = () => { sessionStorage.removeItem(KEY); session?.close(); if (!dead) setState({ k: 'ended' }); };
        session.onRemoved = end;
        session.onSignedOut = end;
        if (!dead) setState({ k: 'ready', session, label: info.label, endsAt: info.expiresAt, allow: info.allow ?? [] });
      } catch (e) {
        sessionStorage.removeItem(KEY);
        if (dead) return;
        if (e instanceof ApiError && e.status === 404) setState({ k: 'ended' });
        else setState({ k: 'bad', error: errorText(e) });
      }
    })();
    return () => { dead = true; session?.close(); };
  }, [d]);

  switch (state.k) {
    case 'opening': return <main className="boot"><div className="boot-spinner" aria-hidden /></main>;
    case 'bad': return <Notice icon={<Link2OffIcon />} title={t.hub.guest.badTitle} body={state.error} />;
    case 'already': return <Notice icon={<TabletIcon />} title={t.hub.guest.alreadyTitle} body={t.hub.guest.alreadyBody} home />;
    case 'ended': return <Ended />;
    case 'ready': return <GuestView session={state.session} label={state.label} endsAt={state.endsAt} allow={state.allow} onEnd={() => { sessionStorage.removeItem(KEY); state.session.close(); setState({ k: 'ended' }); }} />;
  }
}

function Ended() {
  const t = useT();
  return <Notice icon={<ClockIcon />} title={t.hub.guest.endedTitle} body={t.hub.guest.endedBody} />;
}

function Notice({ icon, title, body, home }: { icon: React.ReactNode; title: string; body: string; home?: boolean }) {
  const t = useT();
  return (
    <Centered className="items-center text-center">
      <Logo className="size-14" />
      <span className="bg-secondary text-secondary-foreground grid size-14 place-items-center rounded-2xl [&_svg]:size-7">{icon}</span>
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{body}</p>
      {home && <Button asChild><a href="/">{t.common.openApp}</a></Button>}
    </Centered>
  );
}

function GuestView({ session, label, endsAt, allow, onEnd }: { session: Session; label: string; endsAt: number; allow: GuestPermission[]; onEnd: () => void }) {
  const t = useT();
  const s = useSession(session);
  const [picked, setPicked] = useState<string | null>(null); // not in the #fragment, which holds the link's secret
  const now = useNow(1000);
  useEffect(() => { if (now >= endsAt) onEnd(); }, [now, endsAt, onEnd]);
  const screens = s.devices.filter((x) => x.role === 'baby' && x.trusted);
  const chosen = screens.find((x) => x.id === picked) ?? (screens.length === 1 ? screens[0] : undefined);

  if (chosen) {
    const back = screens.length > 1
      ? <Button variant="ghost" size="sm" onClick={() => setPicked(null)} aria-label={t.common.back}><ArrowLeftIcon className="flip-rtl" /></Button>
      : undefined;
    return <Watch key={chosen.id} session={s} babyId={chosen.id} guest={{ endsAt, back, allow }} />;
  }
  return (
    <Centered>
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{t.hub.guest.title(label)}</h1>
        <p className="text-muted-foreground">{allow.length ? t.hub.guest.chosen : t.hub.guest.viewOnly}</p>
      </div>
      <h2 className="font-bold">{t.hub.guest.pick}</h2>
      <div className="grid gap-2">
        {screens.map((x) => {
          const on = s.online.has(x.id);
          return (
            <button key={x.id} type="button" onClick={() => setPicked(x.id)} className="bg-card shadow-soft flex w-full items-center gap-3 rounded-2xl border p-4 text-start hover:bg-accent">
              <TabletIcon className="size-5" />
              <span className="flex-1 font-bold">{x.name}</span>
              <span className={on ? 'bg-success size-2.5 rounded-full' : 'bg-muted-foreground/40 size-2.5 rounded-full'} />
            </button>
          );
        })}
        {!screens.length && <p className="text-muted-foreground">{t.hub.guest.off}</p>}
      </div>
    </Centered>
  );
}
