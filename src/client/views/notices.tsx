import { Loader2Icon, WifiOffIcon } from 'lucide-react';
import { useEffect } from 'react';
import type { MeResponse } from '../../shared/protocol';
import { Centered } from '@/components/page';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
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
  return (
    <Notice title="This device was removed" action={<Button size="lg" asChild><a href="/">Start again</a></Button>}>
      A parent removed it from the family, so it can no longer watch or be watched.
    </Notice>
  );
}

export function Offline({ retry }: { retry: () => void }) {
  return (
    <Notice title="Can’t reach Peekaboo" action={<Button size="lg" onClick={retry}><WifiOffIcon /> Try again</Button>}>
      Check that this device is connected to the internet.
    </Notice>
  );
}

export function KeyLost({ onReset }: { onReset: () => void }) {
  return (
    <Notice title="Let’s connect this device again" action={<Button size="lg" onClick={onReset}>Connect again</Button>}>
      <p>The browser cleared this device’s security key, so it has to be connected again. It takes a moment: scan the baby screen’s code, or ask another parent for a link.</p>
      <p className="mt-3 text-sm">Tip: add Peekaboo to your home screen so the browser keeps its key.</p>
    </Notice>
  );
}

/** After joining: wait until the baby screen or the inviting parent approves this device. */
export function Waiting({ me, who }: { me?: MeResponse; who?: { name: string; role: 'parent' | 'baby' } }) {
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
      <h1 className="text-3xl font-extrabold tracking-tight">Almost there</h1>
      <p className="text-muted-foreground text-lg">
        {who?.role === 'baby'
          ? <>Connecting to <strong className="text-foreground">{name}</strong>. Keep its code on screen for a moment.</>
          : name
            ? <><strong className="text-foreground">{name}</strong> needs to tap <strong className="text-foreground">Allow</strong>. They’ll see the request when they open Peekaboo.</>
            : <>The device that invited you needs to tap <strong className="text-foreground">Allow</strong>. This screen continues by itself.</>}
      </p>
      {me && <p className="text-muted-foreground text-sm">This device: {me.device.name}</p>}
    </Centered>
  );
}
