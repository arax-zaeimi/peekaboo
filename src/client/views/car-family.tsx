// Car mode with internet: phones already in the family find each other through Peekaboo's relay,
// so there is nothing to scan. A parent's phone lists the family's baby screens to watch; a baby
// screen can wait in a dark "car seat standby" and starts sending as soon as a parent watches
// (the baby screen already answers family parents by itself). Calls stay end to end encrypted
// and signed by each device's own key, exactly as in the Monitor.
//
// Without internet none of this shows, and car mode works as before, phone to phone.
import { CarIcon, EyeIcon, Loader2Icon, MoonIcon, SmartphoneIcon } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { FamilyDevice } from '@/lib/identity';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { loadIdentity } from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import { Session } from '@/lib/session';
import { cn } from '@/lib/utils';

/** Turns the baby screen on in car seat standby, then opens it. */
export function startCarStandby(): void {
  prefs.set('carStandby', true);
  prefs.set('running', true);
  location.href = '/';
}

/** This phone's family, if it is in one and the server answers quickly. Null offline. */
async function loadFamily(): Promise<Session | null> {
  if (!navigator.onLine) return null;
  try {
    const me = await Promise.race([api.me(), new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), 5000))]);
    if (!me.device.approved || me.device.role === 'guest') return null;
    const identity = await loadIdentity();
    if (!identity || identity.id !== me.device.id) return null;
    return await Session.create(identity, me);
  } catch { return null; }
}

/** undefined while looking. */
export function useFamily(): Session | null | undefined {
  const [s, setS] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    let dead = false;
    let made: Session | null = null;
    void loadFamily().then((x) => { made = x; if (dead) x?.close(); else setS(x); });
    return () => { dead = true; made?.close(); };
  }, []);
  return s;
}

function useOnline(s: Session): Set<string> {
  return useSyncExternalStore((fn) => s.subscribe(fn), () => s.online);
}

/** At the top of car mode's first screen: the family way, when there is one. */
export function FamilyCar({ s }: { s: Session | null | undefined }) {
  const t = useT();
  if (s === undefined) {
    return <p className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2Icon className="size-4 animate-spin" /> {t.car.family.looking}</p>;
  }
  if (!s) return null;
  return s.role === 'baby' ? <StandbyOffer /> : <BabyList s={s} />;
}

function Panel({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="bg-card shadow-soft grid gap-3 rounded-2xl border p-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold"><CarIcon className="text-primary size-5" /> {title}</h2>
        <p className="text-muted-foreground text-sm">{text}</p>
      </div>
      {children}
    </section>
  );
}

function StandbyOffer() {
  const t = useT();
  return (
    <Panel title={t.car.family.standbyTitle} text={t.car.family.standbyText}>
      <Button size="xl" onClick={startCarStandby}><MoonIcon /> {t.car.family.standbyStart}</Button>
    </Panel>
  );
}

function BabyList({ s }: { s: Session }) {
  const t = useT();
  const online = useOnline(s);
  const babies = s.devices.filter((d): d is FamilyDevice => d.role === 'baby' && d.trusted);
  if (!babies.length) return null;
  return (
    <Panel title={t.car.family.watchTitle} text={t.car.family.watchText}>
      <ul className="grid gap-2">
        {babies.map((d) => {
          const on = online.has(d.id);
          return (
            <li key={d.id} className="flex items-center gap-3">
              <SmartphoneIcon className="text-muted-foreground size-5 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{d.name}</span>
                <span className={cn('flex items-center gap-1.5 text-xs font-semibold', on ? 'text-success' : 'text-muted-foreground')}>
                  <span className={cn('size-1.5 rounded-full', on ? 'bg-success' : 'bg-muted-foreground')} />
                  {on ? t.car.family.online : t.car.family.offline}
                </span>
              </span>
              <Button size="sm" variant={on ? 'default' : 'outline'} disabled={!on} asChild={on}>
                {on ? <a href={`/#watch/${d.id}`}><EyeIcon /> {t.car.family.watch}</a> : <span><EyeIcon /> {t.car.family.watch}</span>}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground text-xs">{t.car.family.offlineHint}</p>
    </Panel>
  );
}
