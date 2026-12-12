import { CarIcon, Loader2Icon, WifiOffIcon } from 'lucide-react';
import { useEffect } from 'react';
import type { MeResponse, Role } from '../../shared/protocol';
import { Centered } from '@/components/page';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Rich, useT } from '@/i18n';
import { api, ApiError } from '@/lib/api';

function Notice({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Centered className="text-center">
      <Logo className="mx-auto size-16" />
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      <div className="text-muted-foreground text-lg">{children}</div>
      {action}
    </Centered>
  );
}

export function Removed() {
  const t = useT();
  return (
    <Notice title={t.notices.removedTitle} action={<Button size="lg" asChild><a href="/">{t.notices.startAgain}</a></Button>}>
      {t.notices.removedBody}
    </Notice>
  );
}

export function Offline({ retry }: { retry: () => void }) {
  const t = useT();
  return (
    <Notice title={t.notices.offlineTitle} action={
      <div className="grid gap-3">
        <Button size="lg" onClick={retry}><WifiOffIcon /> {t.notices.tryAgain}</Button>
        <p className="text-muted-foreground"><Rich text={t.notices.carHint} /></p>
        <Button size="lg" variant="outline" asChild><a href="/car"><CarIcon /> {t.car.entry}</a></Button>
      </div>
    }>
      {t.notices.offlineBody}
    </Notice>
  );
}

export function KeyLost({ onReset, signIn }: { onReset: () => void; signIn?: boolean }) {
  const t = useT();
  return (
    <Notice title={t.notices.keyLostTitle} action={<Button size="lg" onClick={onReset}>{signIn ? t.hub.auth.keyLostSignIn : t.notices.connectAgain}</Button>}>
      <p>{t.notices.keyLostBody}</p>
      <p className="mt-3 text-sm">{t.notices.keyLostTip}</p>
    </Notice>
  );
}

/** After joining: wait until the baby screen or the inviting parent approves this device. */
export function Waiting({ me, who }: { me?: MeResponse; who?: { name: string; role: Role } }) {
  const t = useT();
  useEffect(() => {
    let dead = false;
    const check = async () => {
      if (dead) return;
      try {
        const m = await api.me();
        if (m.device.approved) { location.href = '/'; return; }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) { location.href = '/'; return; }
      }
      setTimeout(check, 2000);
    };
    const id = setTimeout(check, 1500);
    return () => { dead = true; clearTimeout(id); };
  }, []);
  const name = who?.name;
  return (
    <Centered className="text-center">
      <Loader2Icon className="text-primary mx-auto size-12 animate-spin" aria-hidden />
      <h1 className="text-3xl font-extrabold tracking-tight">{t.notices.waitingTitle}</h1>
      <p className="text-muted-foreground text-lg">
        <Rich text={who?.role === 'baby' && name ? t.notices.waitingBaby(name) : name ? t.notices.waitingParent(name) : t.notices.waitingUnknown} />
      </p>
      {me && <p className="text-muted-foreground text-sm">{t.notices.thisDeviceIs(me.device.name)}</p>}
    </Centered>
  );
}
