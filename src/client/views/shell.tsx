// The parent app: navigation, the baby switcher, logging sheets, and the screens.
import {
  ActivityIcon, BarChart3Icon, CheckIcon, ChevronDownIcon, HeartPulseIcon, HomeIcon, PlusIcon, SettingsIcon, VideoIcon, WifiOffIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isPet, type EntryType } from '../../shared/care';
import type { ServerFeatures } from '../../shared/protocol';
import { Logo } from '@/components/logo';
import { Page } from '@/components/page';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { newSignIns } from '@/lib/approvals';
import { loadBabies, selectBaby, useBabies, useCareSync } from '@/lib/care-store';
import { useHash, useSession } from '@/lib/hooks';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';
import { AuthFlow } from './auth';
import { MemberForm } from './member-form';
import { Connect } from './connect';
import { Growth } from './growth';
import { Health } from './health';
import { LogPicker, LogSheet, type SheetTarget } from './log';
import { AddScreen, Approvals, InviteParent, Monitor, useWebApprovals } from './monitor';
import { PetCard } from './pet-card';
import { PetHealth } from './pet-health';
import { PetLogPicker, PetLogSheet } from './pet-log';
import { PetReports } from './pet-reports';
import { PetToday } from './pet-today';
import { PetWeight } from './pet-weight';
import { Reports } from './reports';
import { BabyAvatar, Settings } from './settings';
import { Today } from './today';
import { Watch } from './watch';

const NO_FEATURES: ServerFeatures = { google: false, ai: false, aiProvider: null, push: false };

type Tab = 'today' | 'monitor' | 'reports' | 'growth' | 'health' | 'settings';

export function ParentApp({ session }: { session: Session }) {
  const s = useSession(session);
  const t = useT();
  const hash = useHash();
  const approvals = useWebApprovals(s);
  const { babies, baby } = useBabies();
  const [features, setFeatures] = useState<ServerFeatures>(NO_FEATURES);
  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const [picking, setPicking] = useState(false);
  useCareSync(s);
  useEffect(() => { void api.features().then(setFeatures).catch(() => {}); }, []);

  if (hash.startsWith('watch/')) return <Watch key={hash} session={s} babyId={hash.slice(6)} approvals={<Approvals list={approvals} s={s} />} />;
  if (hash === 'create-account') return <AuthFlow initial="signup" google={features.google} exit={() => { location.hash = 'settings/account'; }} />;
  if (hash === 'scan') return <Page back="#monitor" title={t.addBaby.scanTitle}><Connect me={s.me} session={s} /></Page>;

  const tab: Tab = hash.startsWith('settings') || hash === 'invite' ? 'settings'
    : hash === 'monitor' || hash === 'add-screen' ? 'monitor'
      : hash === 'reports' ? 'reports' : hash === 'growth' ? 'growth' : hash === 'health' || hash === 'card' ? 'health' : 'today';
  const pending = approvals.length + newSignIns(s).length;
  const pet = !!baby && isPet(baby);

  const open = (target: SheetTarget) => { setPicking(false); setSheet(target); };
  const pick = (type: EntryType) => open({ type });

  let body: ReactNode;
  if (hash === 'invite') body = <InviteParent s={s} approvals={approvals} />;
  else if (hash === 'add-screen') body = <AddScreen />;
  else if (tab === 'monitor') body = <Monitor s={s} approvals={approvals} />;
  else if (tab === 'settings') body = <Settings s={s} page={hash.split('/')[1] ?? ''} features={features} />;
  else if (babies === null) body = <div className="bg-muted h-64 animate-pulse rounded-2xl" />;
  else if (!baby) body = <FirstBaby />;
  else if (tab === 'reports') body = pet ? <PetReports key={baby.id} baby={baby} /> : <Reports key={baby.id} baby={baby} />;
  else if (tab === 'growth') body = pet ? <PetWeight key={baby.id} baby={baby} open={open} /> : <Growth s={s} baby={baby} features={features} open={open} />;
  else if (hash === 'card' && pet) body = <PetCard key={baby.id} baby={baby} />;
  else if (tab === 'health') body = pet ? <PetHealth key={baby.id} s={s} baby={baby} features={features} open={open} /> : <Health baby={baby} open={open} />;
  else {
    body = (
      <TodayWithExtras s={s} approvals={approvals}>
        {pet ? <PetToday s={s} baby={baby} features={features} open={open} more={() => setPicking(true)} /> : <Today s={s} baby={baby} features={features} open={open} more={() => setPicking(true)} />}
      </TodayWithExtras>
    );
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr] print:block">
      <Sidebar tab={tab} pending={pending} pet={pet} onLog={() => setPicking(true)} canLog={!!baby} />
      <div className="min-w-0">
        <TopBar s={s} tab={tab} />
        <main className="rise mx-auto w-full max-w-3xl px-4 pt-4 pb-tabs lg:px-8 lg:pt-8 lg:pb-12" key={tab}>{body}</main>
      </div>
      <BottomTabs tab={tab} pending={pending} pet={pet} onLog={() => setPicking(true)} canLog={!!baby} />
      {pet ? <PetLogPicker open={picking} onOpenChange={setPicking} onPick={pick} /> : <LogPicker open={picking} onOpenChange={setPicking} onPick={pick} />}
      {baby && (pet ? <PetLogSheet baby={baby} target={sheet} onClose={() => setSheet(null)} /> : <LogSheet baby={baby} target={sheet} onClose={() => setSheet(null)} />)}
    </div>
  );
}

/** Approvals and the account nudge sit above Today. */
function TodayWithExtras({ s, approvals, children }: { s: Session; approvals: ReturnType<typeof useWebApprovals>; children: ReactNode }) {
  const t = useT();
  return (
    <div className="grid gap-5">
      <Approvals list={approvals} s={s} />
      {!s.me.account && (
        <div className="bg-primary/8 border-primary/20 flex flex-wrap items-center gap-3 rounded-2xl border p-4">
          <div className="min-w-0 flex-1">
            <p className="font-bold">{t.hub.today.accountTitle}</p>
            <p className="text-muted-foreground text-sm">{t.hub.today.accountBody}</p>
          </div>
          <Button asChild><a href="#create-account">{t.hub.today.accountButton}</a></Button>
        </div>
      )}
      {children}
    </div>
  );
}

function FirstBaby() {
  const t = useT();
  return (
    <MemberForm headings submitLabel={t.hub.auth.start} onSubmit={async (b) => { await api.addBaby(b); await loadBabies(); }} />
  );
}

// ---------- navigation ----------
const TABS: { id: Tab; href: string; icon: typeof HomeIcon }[] = [
  { id: 'today', href: '#today', icon: HomeIcon },
  { id: 'monitor', href: '#monitor', icon: VideoIcon },
  { id: 'reports', href: '#reports', icon: BarChart3Icon },
  { id: 'growth', href: '#growth', icon: ActivityIcon },
  { id: 'health', href: '#health', icon: HeartPulseIcon },
];

function Badge({ n }: { n: number }) {
  return n ? <span className="bg-destructive absolute -end-1 -top-1 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white">{n}</span> : null;
}

/** The tab names; a pet's Growth tab is its weight. */
function useLabels(pet: boolean) {
  const t = useT();
  return (id: Tab) => (pet && id === 'growth' ? t.hub.pets.nav.growth : t.hub.nav[id]);
}

function BottomTabs({ tab, pending, pet, onLog, canLog }: { tab: Tab; pending: number; pet: boolean; onLog: () => void; canLog: boolean }) {
  const t = useT();
  const label = useLabels(pet);
  const item = (x: (typeof TABS)[number]) => (
    <a key={x.id} href={x.href} aria-current={tab === x.id ? 'page' : undefined}
      className={cn('flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-semibold transition-colors max-[359px]:text-[10px]', tab === x.id ? 'text-primary' : 'text-muted-foreground')}>
      <span className="relative"><x.icon className="size-6" strokeWidth={tab === x.id ? 2.4 : 2} />{x.id === 'monitor' && <Badge n={pending} />}</span>
      {label(x.id)}
    </a>
  );
  return (
    <nav aria-label={t.hub.nav.menu} className="bg-card/90 print:hidden fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden">
      <div className="mx-auto flex max-w-lg items-end px-2">
        {/* Two halves of the same width, so the log button stays in the middle. */}
        <div className="flex flex-1">{TABS.slice(0, 2).map(item)}</div>
        <div className="flex w-16 shrink-0 justify-center max-[359px]:w-14">
          <button type="button" onClick={onLog} disabled={!canLog} aria-label={t.hub.nav.log}
            className="bg-primary text-primary-foreground focus-visible:ring-ring/50 -mt-5 grid size-14 place-items-center rounded-2xl shadow-lg shadow-primary/30 transition-transform outline-none focus-visible:ring-[3px] active:scale-95 disabled:opacity-50">
            <PlusIcon className="size-7" strokeWidth={2.5} />
          </button>
        </div>
        <div className="flex flex-1">{TABS.slice(2).map(item)}</div>
      </div>
    </nav>
  );
}

function Sidebar({ tab, pending, pet, onLog, canLog }: { tab: Tab; pending: number; pet: boolean; onLog: () => void; canLog: boolean }) {
  const t = useT();
  const label = useLabels(pet);
  const all = [...TABS, { id: 'settings' as Tab, href: '#settings', icon: SettingsIcon }];
  return (
    <aside className="bg-card sticky top-0 hidden h-dvh flex-col gap-6 border-e p-5 lg:flex print:hidden">
      <a href="#today" className="flex items-center gap-2.5 px-2 text-lg font-extrabold tracking-tight"><Logo className="size-9" /> {t.brand}</a>
      <BabySwitcher className="w-full" />
      <Button size="lg" onClick={onLog} disabled={!canLog}><PlusIcon /> {t.hub.nav.log}</Button>
      <nav aria-label={t.hub.nav.menu} className="grid gap-1">
        {all.map((x) => (
          <a key={x.id} href={x.href} aria-current={tab === x.id ? 'page' : undefined}
            className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5 font-semibold transition-colors', tab === x.id ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
            <span className="relative"><x.icon className="size-5" />{x.id === 'monitor' && <Badge n={pending} />}</span>
            {label(x.id)}
          </a>
        ))}
      </nav>
    </aside>
  );
}

function TopBar({ s, tab }: { s: Session; tab: Tab }) {
  const t = useT();
  const a = s.me.account;
  return (
    <header className="bg-background/85 sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)] backdrop-blur-lg lg:border-none lg:bg-transparent lg:backdrop-blur-none print:hidden">
      <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 lg:hidden">
        <BabySwitcher />
        <div className="flex-1" />
        {!s.sig.up && <span className="text-warning flex items-center gap-1 text-xs font-bold"><WifiOffIcon className="size-4" /> {t.hub.nav.offline}</span>}
        <a href="#settings" aria-label={t.hub.nav.settings} aria-current={tab === 'settings' ? 'page' : undefined}
          className={cn('grid size-10 place-items-center rounded-full font-bold transition-colors', a ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-accent')}>
          {a ? a.name.slice(0, 1).toUpperCase() : <SettingsIcon className="size-5" />}
        </a>
      </div>
      {!s.sig.up && <p className="text-warning hidden px-8 pt-4 text-sm font-bold lg:block">{t.hub.nav.offline}</p>}
    </header>
  );
}

function BabySwitcher({ className }: { className?: string }) {
  const t = useT();
  const { babies, baby } = useBabies();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!baby) return <a href="#today" className="flex items-center gap-2 font-extrabold lg:hidden"><Logo className="size-8" /> {t.brand}</a>;
  return (
    <div ref={ref} className={cn('relative', className)}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="listbox" aria-label={t.hub.nav.switchBaby}
        className="hover:bg-accent flex w-full items-center gap-2.5 rounded-full py-1 ps-1 pe-3 transition-colors lg:rounded-xl lg:border lg:p-2">
        <BabyAvatar baby={baby} className="size-9" />
        <span className="min-w-0 flex-1 truncate text-start font-bold">{baby.name}</span>
        <ChevronDownIcon className="text-muted-foreground size-4" />
      </button>
      {open && (
        <div role="listbox" className="bg-popover rise absolute start-0 top-full z-50 mt-2 grid w-64 gap-1 rounded-2xl border p-2 shadow-xl">
          {(babies ?? []).map((b) => (
            <button key={b.id} type="button" role="option" aria-selected={b.id === baby.id} onClick={() => { selectBaby(b.id); setOpen(false); }}
              className="hover:bg-accent flex items-center gap-3 rounded-xl p-2 text-start">
              <BabyAvatar baby={b} className="size-8 text-sm" />
              <span className="flex-1 truncate font-semibold">{b.name}</span>
              {b.id === baby.id && <CheckIcon className="text-primary size-4" />}
            </button>
          ))}
          <a href="#settings/babies" onClick={() => setOpen(false)} className="text-primary hover:bg-accent flex items-center gap-3 rounded-xl p-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-full border border-dashed"><PlusIcon className="size-4" /></span>
            {t.hub.nav.addBaby}
          </a>
        </div>
      )}
    </div>
  );
}
