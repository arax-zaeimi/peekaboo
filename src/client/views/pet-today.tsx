// Today for a pet: anything worth a call to the vet, one-tap logging, what is due, today's totals, the week and the timeline.
import { EyeIcon, FootprintsIcon, PhoneIcon, PlusIcon, ShieldCheckIcon, SquareIcon, SyringeIcon, TriangleAlertIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { summarize, totalsOf, type Baby } from '../../shared/care';
import { dueNow, petWatch, shotStatuses, weightPoints, type Flag } from '../../shared/pets';
import type { ServerFeatures } from '../../shared/protocol';
import { ColumnChart } from '@/components/charts';
import { Segmented, SectionTitle, Stat } from '@/components/kit';
import { toast } from '@/components/toaster';
import { Button } from '@/components/ui/button';
import { clock, digits, useLang, useT } from '@/i18n';
import { useEntries, usePlans, useSaveEntry } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { useNow } from '@/lib/hooks';
import { flagText, petAge, petChart, petSnapshot, petTiles, PET_METRICS, type PetMetric } from '@/lib/pet-view';
import type { Session } from '@/lib/session';
import { DAY, startOfDay } from '@/lib/today';
import { cn } from '@/lib/utils';
import { InsightCard } from './insights';
import { describe, stopTimer, type SheetTarget } from './log';
import { DueRow, useMarkDone } from './pet-plans';
import { Quick, Since, Timeline } from './today';

const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export function PetToday({ s, baby, features, open, more }: { s: Session; baby: Baby; features: ServerFeatures; open: (t: SheetTarget) => void; more: () => void }) {
  const t = useT();
  const P = t.hub.pets;
  const now = useNow(15_000);
  const today = startOfDay(now);
  const species = baby.pet?.species ?? 'other';
  // The window only moves at midnight, so it doesn't refetch every tick.
  const { entries } = useEntries(baby.id, { from: today - 6 * DAY, to: today + 2 * DAY });
  const { entries: weights } = useEntries(baby.id, { all: ['weight'] });
  const { entries: shots } = useEntries(baby.id, { all: ['shot'] });
  const { entries: doses } = useEntries(baby.id, { from: today - 390 * DAY, to: today + 2 * DAY, types: ['med', 'groom'] });
  const { plans } = usePlans(baby.id);
  const save = useSaveEntry();
  const markDone = useMarkDone(baby);

  const list = entries ?? [];
  const snap = petSnapshot(list, today);
  const flags = useMemo(() => petWatch(baby.birthDate, list, weightPoints(weights ?? []), now), [baby.birthDate, list, weights, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const dues = useMemo(() => dueNow(plans ?? [], doses ?? [], now), [plans, doses, now]);
  const gaps = shotStatuses(species, shots ?? [], now).filter((x) => x.state === 'overdue' || x.state === 'soon');
  const overdueShots = gaps.filter((x) => x.state === 'overdue').length;
  const week = summarize(list, 7, now);
  const latestWeight = weightPoints(weights ?? []).at(-1);

  const toggleWalk = async () => {
    try {
      if (snap.runningWalk) await stopTimer(save, snap.runningWalk);
      else { await save({ babyId: baby.id, at: Date.now(), end: null, data: { type: 'walk' } }); toast.success(t.hub.log.timerStarted); }
    } catch (e) { toast.error(errorText(e)); }
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="grid grid-cols-1 gap-1">
        <p className="text-muted-foreground font-semibold">{t.hub.today.greeting(new Date(now).getHours())}</p>
        <h1 className="text-[1.9rem] leading-tight font-extrabold tracking-tight">{baby.name}</h1>
        <p className="text-muted-foreground">
          {[P.species[species], baby.pet?.breed, P.today.old(digits(petAge(baby.birthDate, t, now))), latestWeight && `${digits(latestWeight.kg)} kg`].filter(Boolean).join(' · ')}
        </p>
      </header>

      {flags.length > 0 && <WatchCard baby={baby} flags={flags} />}

      {snap.runningWalk && <WalkTimer start={snap.runningWalk.at} now={now} onStop={() => void toggleWalk()} onEdit={() => open({ type: 'walk', entry: snap.runningWalk })} />}

      <section aria-label={t.hub.today.quick} className="grid grid-cols-5 gap-2">
        <Quick type="meal" label={P.today.quick.meal} onClick={() => open({ type: 'meal' })} />
        <Quick type="walk" label={snap.runningWalk ? P.today.stopWalk : P.today.quick.walk} onClick={() => void toggleWalk()} active={!!snap.runningWalk} />
        <Quick type="potty" label={P.today.quick.potty} onClick={() => open({ type: 'potty' })} />
        <Quick type="water" label={P.today.quick.water} onClick={() => open({ type: 'water' })} />
        <button type="button" onClick={more}
          className="bg-card shadow-soft focus-visible:ring-ring/50 flex flex-col items-center gap-2 rounded-2xl border px-1 py-3.5 text-sm font-bold transition-all outline-none hover:-translate-y-0.5 focus-visible:ring-[3px]">
          <span className="bg-primary text-primary-foreground grid size-10 place-items-center rounded-xl"><PlusIcon className="size-5" /></span>
          {t.hub.today.more}
        </button>
      </section>

      <section className="grid grid-cols-1 gap-3">
        <SectionTitle action={<Button size="sm" variant="ghost" asChild><a href="#health">{P.today.manage}</a></Button>}>{P.today.careTitle}</SectionTitle>
        {dues.length ? (
          <ul className="bg-card shadow-soft divide-y rounded-2xl border">
            {dues.map((d) => <DueRow key={`${d.plan.id}-${d.slot ?? 0}`} due={d} now={now} onDone={() => void markDone(d.plan)} />)}
          </ul>
        ) : <p className="bg-card text-muted-foreground shadow-soft rounded-2xl border p-4 text-center text-sm">{P.today.nothingDue}</p>}
      </section>

      <section className="grid grid-cols-3 gap-2">
        <Since label={P.today.lastMeal} at={snap.lastMeal?.at ?? null} now={now} tone="meal" detail={snap.lastMeal ? describe(snap.lastMeal, t) : undefined}
          onClick={snap.lastMeal ? () => open({ type: 'meal', entry: snap.lastMeal }) : undefined} />
        <Since label={P.today.lastBathroom} at={snap.lastPotty?.at ?? null} now={now} tone="potty" detail={snap.lastPotty ? describe(snap.lastPotty, t) : undefined}
          onClick={snap.lastPotty ? () => open({ type: 'potty', entry: snap.lastPotty }) : undefined} />
        <Since label={snap.runningWalk ? P.today.walkingNow : P.today.lastWalk} at={snap.runningWalk?.at ?? snap.lastWalk?.at ?? null} now={now} tone="walk" raw={!!snap.runningWalk}
          onClick={snap.lastWalk ? () => open({ type: 'walk', entry: snap.lastWalk }) : undefined} />
      </section>

      {gaps.length > 0 && (
        <a href="#health" className={cn('flex items-center gap-3 rounded-2xl border p-4 transition-colors', overdueShots ? 'border-health/40 bg-health/8' : 'bg-card shadow-soft hover:bg-accent')}>
          <span className="bg-health/12 text-health grid size-10 shrink-0 place-items-center rounded-xl"><SyringeIcon className="size-5" /></span>
          <span className="flex-1 font-bold">{overdueShots ? P.today.shotsOverdue(overdueShots) : P.today.shotsSoon(gaps.length)}</span>
          <span className="text-primary text-sm font-bold">{P.today.seeHealth}</span>
        </a>
      )}

      <section className="grid grid-cols-1 gap-3">
        <SectionTitle>{t.hub.today.totals}</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {petTiles(totalsOf(snap.todays), t, (x) => digits(x)).map((x) => <Stat key={x.key} tone={x.key} label={x.label} value={x.value} sub={x.sub} />)}
        </div>
      </section>

      <InsightCard s={s} baby={baby} features={features} compact />

      <WeekCard week={week} />

      <Timeline baby={baby} today={today} todays={entries === null ? null : snap.todays} open={open} />

      <p className="text-muted-foreground flex items-center justify-center gap-2 text-xs"><ShieldCheckIcon className="size-4" /> {t.hub.auth.privacy}</p>
    </div>
  );
}

/** What in the last days is worth a call to the vet, with a button to make the call. */
export function WatchCard({ baby, flags }: { baby: Baby; flags: Flag[] }) {
  const t = useT();
  const P = t.hub.pets;
  const species = baby.pet?.species ?? 'other';
  const urgent = flags.some((f) => f.level === 'urgent');
  const vet = baby.pet?.vet, er = baby.pet?.emergencyVet;
  const toxin = flags.some((f) => f.sign === 'ate-toxin');
  return (
    <section role="alert" className={cn('grid grid-cols-1 gap-3 rounded-2xl border p-4', urgent ? 'border-destructive/40 bg-destructive/8' : 'border-warning/40 bg-warning/10')}>
      <div className="flex items-center gap-2.5">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl text-white', urgent ? 'bg-destructive' : 'bg-warning')}>{urgent ? <TriangleAlertIcon className="size-5" /> : <EyeIcon className="size-5" />}</span>
        <h2 className="text-lg font-bold tracking-tight">{P.today.watchTitle}</h2>
      </div>
      <ul className="grid grid-cols-1 gap-2">
        {flags.map((f, i) => (
          <li key={`${f.id}-${i}`} className="flex gap-2.5">
            <span className={cn('mt-2 size-1.5 shrink-0 rounded-full', f.level === 'urgent' ? 'bg-destructive' : 'bg-warning')} />
            <span className={cn(f.level === 'urgent' && 'font-bold')}>{flagText(f, t, species, (x) => digits(x))}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {vet?.phone && <Button asChild variant={urgent ? 'outline' : 'default'}><a href={tel(vet.phone)}><PhoneIcon /> {P.today.callVet(vet.name)}</a></Button>}
        {er?.phone && <Button asChild variant={urgent ? 'default' : 'outline'} className={urgent ? 'bg-destructive hover:bg-destructive/90' : ''}><a href={tel(er.phone)}><PhoneIcon /> {P.today.callEmergency}</a></Button>}
      </div>
      {!vet?.phone && !er?.phone && <p className="text-muted-foreground text-sm">{P.today.noVetPhone}</p>}
      {toxin && <p className="text-sm font-semibold">{P.card.poison}</p>}
      <p className="text-muted-foreground text-xs">{P.today.watchSub}</p>
    </section>
  );
}

function WalkTimer({ start, now, onStop, onEdit }: { start: number; now: number; onStop: () => void; onEdit: () => void }) {
  const t = useT();
  const tick = useNow(1000);
  const secs = Math.max(0, (Math.max(now, tick) - start) / 1000);
  return (
    <section className="rise flex items-center gap-4 rounded-2xl bg-[oklch(0.5_0.13_150)] p-4 text-white shadow-lg">
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15"><FootprintsIcon className="size-5" /></span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-white/80">{t.hub.pets.today.walkingNow}</span>
          <span className="tnum block text-3xl font-extrabold tracking-tight">{clock(secs)}</span>
        </span>
      </button>
      <Button onClick={onStop} size="lg" className="bg-white text-[oklch(0.3_0.05_150)] hover:bg-white/90"><SquareIcon className="size-4 fill-current" /> {t.hub.pets.today.stopWalk}</Button>
    </section>
  );
}

function WeekCard({ week }: { week: ReturnType<typeof summarize> }) {
  const t = useT();
  const lang = useLang();
  const [metric, setMetric] = useState<PetMetric>('meals');
  const { data, tone, title } = petChart(week, metric, t, lang, digits);
  const color = { feed: 'fill-feed', growth: 'fill-growth', diaper: 'fill-diaper', pump: 'fill-pump' }[tone];
  return (
    <section className="bg-card shadow-soft grid grid-cols-1 gap-4 rounded-2xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight">{t.hub.pets.today.week}</h2>
        <Segmented label={t.hub.pets.today.week} value={metric} onChange={setMetric} className="w-full sm:w-auto" options={PET_METRICS.map((m) => ({ value: m, label: t.hub.pets.chart.labels[m]! }))} />
      </div>
      <ColumnChart key={metric} data={data} color={color} title={title} format={(v) => digits(metric === 'walks' ? t.hub.dur(v) : String(Math.round(v)))} />
      <p className="text-muted-foreground text-xs">{title}</p>
    </section>
  );
}
