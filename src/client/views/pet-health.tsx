// Health for a pet: shots and when the next is due, repeating care, vet visits and the sitter card.
import { CheckIcon, FileTextIcon, PencilIcon, PlusIcon, StethoscopeIcon, SyringeIcon } from 'lucide-react';
import { useMemo } from 'react';
import type { Baby } from '../../shared/care';
import { dueNow, petWatch, shotStatuses, weightPoints, type ShotState } from '../../shared/pets';
import { Empty, PageTitle, SectionTitle, TypeIcon } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { digits, shortDate, useLang, useT } from '@/i18n';
import { useEntries, usePlans } from '@/lib/care-store';
import { useNow } from '@/lib/hooks';
import { DAY, startOfDay } from '@/lib/today';
import { cn } from '@/lib/utils';
import { describe, type SheetTarget } from './log';
import { PlansSection } from './pet-plans';
import type { ServerFeatures } from '../../shared/protocol';
import type { Session } from '@/lib/session';
import { AskBox, InsightCard } from './insights';
import { WatchCard } from './pet-today';

const STATE_STYLE: Record<ShotState, string> = {
  overdue: 'bg-health/12 text-health', soon: 'bg-warning/15 text-warning', none: 'bg-muted text-muted-foreground', ok: 'bg-success/15 text-success',
};

export function PetHealth({ s, baby, features, open }: { s: Session; baby: Baby; features: ServerFeatures; open: (t: SheetTarget) => void }) {
  const t = useT();
  const lang = useLang();
  const P = t.hub.pets, H = P.health;
  const now = useNow(60_000);
  const today = startOfDay(now);
  const species = baby.pet?.species ?? 'other';
  const { entries: shots } = useEntries(baby.id, { all: ['shot'] });
  const { entries: visits } = useEntries(baby.id, { all: ['vet'] });
  const { entries: weights } = useEntries(baby.id, { all: ['weight'] });
  const { entries: recent } = useEntries(baby.id, { from: today - 6 * DAY, to: today + 2 * DAY });
  const { entries: doses } = useEntries(baby.id, { from: today - 390 * DAY, to: today + 2 * DAY, types: ['med', 'groom'] });
  const { plans } = usePlans(baby.id);

  const statuses = useMemo(() => shotStatuses(species, shots ?? [], now), [species, shots, now]);
  const flags = useMemo(() => petWatch(baby.birthDate, recent ?? [], weightPoints(weights ?? []), now), [baby.birthDate, recent, weights, now]);
  const overdue = dueNow(plans ?? [], doses ?? [], now).filter((d) => d.status === 'overdue');
  const day = (iso: string) => digits(shortDate(new Date(iso + 'T12:00'), lang));
  const guide = H.guide[species] ?? H.guide.other!;
  const vetList = (visits ?? []).slice().sort((a, b) => b.at - a.at);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageTitle title={H.title} sub={baby.name} />

      {flags.length > 0 && <WatchCard baby={baby} flags={flags} />}
      <InsightCard s={s} baby={baby} features={features} />
      <AskBox s={s} baby={baby} features={features} />

      {overdue.length > 0 && <p className="text-health bg-health/8 border-health/40 rounded-2xl border p-4 font-bold">{overdue.map((d) => d.plan.data.name).join(', ')} · {P.plans.status.overdue}</p>}

      <section className="grid grid-cols-1 gap-3">
        <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => open({ type: 'shot' })}><PlusIcon /> {H.addShot}</Button>}>{H.shots}</SectionTitle>
        <p className="text-muted-foreground -mt-2 text-sm">{H.shotsHelp}</p>
        {statuses.length ? (
          <ul className="bg-card shadow-soft divide-y rounded-2xl border">
            {statuses.map((x) => (
              <li key={x.key}>
                <button type="button" onClick={() => (x.last ? open({ type: 'shot', entry: x.last }) : open({ type: 'shot', preset: { type: 'shot', key: x.key } }))}
                  className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start first:rounded-t-2xl last:rounded-b-2xl">
                  <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', STATE_STYLE[x.state])}>{x.state === 'ok' ? <CheckIcon className="size-5" /> : <SyringeIcon className="size-5" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{P.shots[x.key]}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {[x.last && H.given(digits(shortDate(new Date(x.last.at), lang))), x.dueAgain && H.dueOn(day(x.dueAgain))].filter(Boolean).join(' · ') || H.state.none}
                    </span>
                  </span>
                  <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', STATE_STYLE[x.state])}>{H.state[x.state]}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <Empty icon={<SyringeIcon />} title={H.shots} body={H.shotsHelp} action={<Button onClick={() => open({ type: 'shot' })}><PlusIcon /> {H.addShot}</Button>} />}
        <details className="bg-card shadow-soft rounded-2xl border p-4">
          <summary className="cursor-pointer font-bold">{H.guideTitle}</summary>
          <ul className="mt-3 grid grid-cols-1 gap-2 text-sm">
            {guide.map((line) => <li key={line} className="flex gap-2.5"><span className="bg-health mt-2 size-1.5 shrink-0 rounded-full" />{line}</li>)}
          </ul>
          <p className="text-muted-foreground mt-3 text-xs">{H.guideNote}</p>
        </details>
      </section>

      <PlansSection baby={baby} plans={plans} doses={doses ?? []} now={now} />

      <section className="grid grid-cols-1 gap-3">
        <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => open({ type: 'vet' })}><PlusIcon /> {H.logVisit}</Button>}>{H.visits}</SectionTitle>
        {vetList.length ? (
          <ul className="bg-card shadow-soft divide-y rounded-2xl border">
            {vetList.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => open({ type: 'vet', entry: e })} className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start first:rounded-t-2xl last:rounded-b-2xl">
                  <TypeIcon type="vet" size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{describe(e, t)}</span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {e.data.type === 'vet' && [e.data.vet, e.data.cost !== undefined && H.cost(digits(e.data.cost)), e.data.followUp && H.followUp(day(e.data.followUp))].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="text-muted-foreground text-sm">{digits(shortDate(new Date(e.at), lang))}</span>
                  <PencilIcon aria-hidden className="text-muted-foreground/60 size-3.5 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        ) : <Empty icon={<StethoscopeIcon />} title={H.visits} body={H.noVisits} action={<Button onClick={() => open({ type: 'vet' })}><PlusIcon /> {H.logVisit}</Button>} />}
      </section>

      {baby.pet?.health && (
        <section className="bg-card shadow-soft grid grid-cols-1 gap-2 rounded-2xl border p-5">
          <SectionTitle action={<Button size="sm" variant="ghost" asChild><a href="#settings/babies">{H.editProfile}</a></Button>}>{H.conditions}</SectionTitle>
          <p className="whitespace-pre-wrap">{baby.pet.health}</p>
        </section>
      )}

      <a href="#card" className="bg-card shadow-soft hover:bg-accent flex items-center gap-3 rounded-2xl border p-4 transition-colors">
        <span className="bg-secondary text-secondary-foreground grid size-10 shrink-0 place-items-center rounded-xl"><FileTextIcon className="size-5" /></span>
        <span className="flex-1">
          <span className="block font-bold">{H.cardTitle}</span>
          <span className="text-muted-foreground text-sm">{H.cardHint}</span>
        </span>
        <span className="text-primary text-sm font-bold">{H.openCard}</span>
      </a>
    </div>
  );
}
