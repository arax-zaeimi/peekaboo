// Small building blocks shared by the parent app's screens.
import {
  BoneIcon, CupSodaIcon, EyeIcon, EyeOffIcon, FootprintsIcon, GlassWaterIcon, MilkIcon, MoonIcon, PillIcon, RulerIcon, ScaleIcon, ScissorsIcon,
  SparklesIcon, StethoscopeIcon, StickyNoteIcon, SyringeIcon, ThermometerIcon, DropletsIcon, TriangleAlertIcon, ToiletIcon, type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { EntryType } from '../../shared/care';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useT } from '@/i18n';
import { cn } from '@/lib/utils';

export const TYPE_ICON: Record<EntryType, LucideIcon> = {
  feed: MilkIcon, pump: GlassWaterIcon, sleep: MoonIcon, diaper: DropletsIcon, growth: RulerIcon,
  temp: ThermometerIcon, med: PillIcon, milestone: SparklesIcon, vaccine: SyringeIcon, note: StickyNoteIcon,
  meal: BoneIcon, water: CupSodaIcon, potty: ToiletIcon, walk: FootprintsIcon, symptom: TriangleAlertIcon,
  weight: ScaleIcon, shot: SyringeIcon, vet: StethoscopeIcon, groom: ScissorsIcon,
};

/** Text and soft background classes for each kind of record (colours are theme tokens). */
export const TYPE_TONE: Record<EntryType, string> = {
  feed: 'text-feed bg-feed/12',
  pump: 'text-pump bg-pump/12',
  sleep: 'text-sleep bg-sleep/12',
  diaper: 'text-diaper bg-diaper/12',
  growth: 'text-growth bg-growth/12',
  temp: 'text-health bg-health/12',
  med: 'text-health bg-health/12',
  milestone: 'text-milestone bg-milestone/15',
  vaccine: 'text-health bg-health/12',
  note: 'text-note bg-note/12',
  meal: 'text-feed bg-feed/12',
  water: 'text-pump bg-pump/12',
  potty: 'text-diaper bg-diaper/12',
  walk: 'text-growth bg-growth/12',
  symptom: 'text-health bg-health/12',
  weight: 'text-growth bg-growth/12',
  shot: 'text-health bg-health/12',
  vet: 'text-health bg-health/12',
  groom: 'text-milestone bg-milestone/15',
};

/** Solid dot colour for each kind of record (legends, timeline). */
export const TYPE_DOT: Record<EntryType, string> = {
  feed: 'bg-feed', pump: 'bg-pump', sleep: 'bg-sleep', diaper: 'bg-diaper', growth: 'bg-growth',
  temp: 'bg-health', med: 'bg-health', milestone: 'bg-milestone', vaccine: 'bg-health', note: 'bg-note',
  meal: 'bg-feed', water: 'bg-pump', potty: 'bg-diaper', walk: 'bg-growth', symptom: 'bg-health', weight: 'bg-growth', shot: 'bg-health', vet: 'bg-health', groom: 'bg-milestone',
};

export function TypeIcon({ type, className, size = 'md' }: { type: EntryType; className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const Icon = TYPE_ICON[type];
  return (
    <span className={cn('grid shrink-0 place-items-center', TYPE_TONE[type],
      size === 'sm' ? 'size-8 rounded-lg [&_svg]:size-4' : size === 'lg' ? 'size-14 rounded-2xl [&_svg]:size-7' : 'size-10 rounded-xl [&_svg]:size-5', className)}>
      <Icon aria-hidden />
    </span>
  );
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-9 items-center justify-between gap-3', className)}>
      <h2 className="text-lg font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

export function PageTitle({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-tight">{title}</h1>
        {sub && <p className="text-muted-foreground mt-1">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** A labelled form field. */
export function Field({ label, htmlFor, help, children, className }: { label: ReactNode; htmlFor?: string; help?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid gap-2', className)}>
      <Label htmlFor={htmlFor} className="font-semibold">{label}</Label>
      {children}
      {help && <p className="text-muted-foreground text-sm">{help}</p>}
    </div>
  );
}

export function PasswordInput({ id, value, onChange, autoComplete, autoFocus }: {
  id: string; value: string; onChange: (v: string) => void; autoComplete: 'current-password' | 'new-password'; autoFocus?: boolean;
}) {
  const t = useT();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} dir="ltr"
        autoComplete={autoComplete} autoFocus={autoFocus} required maxLength={200} className="pe-12" spellCheck={false}
      />
      <button
        type="button" onClick={() => setShow(!show)} aria-label={show ? t.hub.auth.hide : t.hub.auth.show} aria-pressed={show}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute inset-y-0 end-0 grid w-12 place-items-center rounded-e-xl outline-none focus-visible:ring-[3px]"
      >
        {show ? <EyeOffIcon className="size-5" /> : <EyeIcon className="size-5" />}
      </button>
    </div>
  );
}

/** Six digits from an authenticator app. */
export function CodeInput({ id, value, onChange, autoFocus }: { id: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <Input
      id={id} value={value} dir="ltr" inputMode="numeric" autoComplete="one-time-code" autoFocus={autoFocus} required
      pattern="[0-9]{6}" maxLength={6} placeholder="123456"
      className="h-14 text-center font-mono text-2xl tracking-[0.5em]"
      onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
    />
  );
}

export function Confirm({ title, body, action, onConfirm, children, destructive = true }: {
  title: string; body: ReactNode; action: string; onConfirm: () => void | Promise<void>; children: ReactNode; destructive?: boolean;
}) {
  const t = useT();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? 'destructive' : 'default'} onClick={() => void onConfirm()}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A number with a label, for "today so far" tiles. */
export function Stat({ label, value, sub, tone, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: EntryType; icon?: ReactNode }) {
  return (
    <div className="bg-card shadow-soft flex min-w-0 flex-col gap-1 rounded-2xl border p-4">
      <div className="text-muted-foreground flex items-center gap-2 text-sm font-semibold">
        {tone && <span className={cn('size-2 rounded-full', TYPE_DOT[tone])} aria-hidden />}
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="tnum text-2xl leading-tight font-extrabold tracking-tight">{value}</div>
      {sub && <div className="text-muted-foreground text-xs font-medium">{sub}</div>}
    </div>
  );
}

/** A big friendly empty state. */
export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="bg-card shadow-soft grid justify-items-center gap-3 rounded-2xl border px-6 py-8 text-center">
      <span className="bg-secondary text-secondary-foreground grid size-14 place-items-center rounded-2xl [&_svg]:size-7">{icon}</span>
      <h3 className="text-lg font-bold">{title}</h3>
      {body && <p className="text-muted-foreground max-w-sm text-sm">{body}</p>}
      {action}
    </div>
  );
}

/** Segmented control with big touch targets. */
export function Segmented<T extends string | number>({ value, onChange, options, className, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('bg-muted grid auto-cols-fr grid-flow-col gap-1 rounded-xl p-1', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={cn('focus-visible:ring-ring/50 flex h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition-all outline-none focus-visible:ring-[3px] [&_svg]:size-4',
            o.value === value ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
