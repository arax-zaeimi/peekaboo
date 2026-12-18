// A pet's weight: the latest weigh-in, how it changed, and the history.
import { PencilIcon, PlusIcon, ScaleIcon } from 'lucide-react';
import { useMemo } from 'react';
import type { Baby } from '../../shared/care';
import { weightChange, weightPoints } from '../../shared/pets';
import { WeightChart } from '@/components/charts';
import { Empty, PageTitle, SectionTitle, Stat } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { digits, shortDate, useLang, useT } from '@/i18n';
import { useEntries } from '@/lib/care-store';
import { useNow } from '@/lib/hooks';
import { DAY } from '@/lib/today';
import type { SheetTarget } from './log';

export function PetWeight({ baby, open }: { baby: Baby; open: (t: SheetTarget) => void }) {
  const t = useT();
  const lang = useLang();
  const W = t.hub.pets.weight;
  const now = useNow(60_000);
  const { entries } = useEntries(baby.id, { all: ['weight'] });
  const points = useMemo(() => weightPoints(entries ?? []), [entries]);
  const latest = points[points.length - 1];
  const c30 = weightChange(points, 30), c90 = weightChange(points, 90);
  const young = Date.now() - new Date(baby.birthDate + 'T12:00').getTime() < 365 * DAY;
  const when = (at: number) => digits(shortDate(new Date(at), lang));
  const kg = (v: number) => digits(Math.round(v * 100) / 100);
  const change = (pct: number | null, days: number) => (pct === null ? undefined : digits(W.change(pct, days)));

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageTitle title={W.title} sub={baby.name} action={<Button onClick={() => open({ type: 'weight' })}><PlusIcon /> {W.add}</Button>} />
      {entries === null ? <div className="bg-muted h-64 animate-pulse rounded-2xl" />
        : !latest ? <Empty icon={<ScaleIcon />} title={W.title} body={W.empty} action={<Button onClick={() => open({ type: 'weight' })}><PlusIcon /> {W.add}</Button>} />
          : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Stat label={W.latest} value={`${kg(latest.kg)} kg`} sub={when(latest.at)} />
                <Stat label={W.scoreLabel} value={latest.bcs ? digits(`${latest.bcs}/9`) : '–'} sub={latest.bcs ? W.scoreNote : undefined} />
              </div>
              {(c30 !== null || c90 !== null) && (
                <div className="bg-card shadow-soft grid grid-cols-1 gap-1 rounded-2xl border p-4 text-sm font-semibold">
                  {change(c30, 30) && <p>{change(c30, 30)}</p>}
                  {change(c90, 90) && <p>{change(c90, 90)}</p>}
                </div>
              )}
              {young && <p className="text-muted-foreground text-sm">{W.young}</p>}
              {points.length > 0 && (
                <section className="bg-card shadow-soft grid grid-cols-1 gap-3 rounded-2xl border p-5">
                  <SectionTitle>{W.chart}</SectionTitle>
                  <WeightChart points={points.map((p) => ({ at: p.at, value: p.kg, tip: `${when(p.at)} · ${kg(p.kg)} kg` }))} unit="kg" title={W.chart} dateLabel={when} now={now} />
                </section>
              )}
              <section className="grid grid-cols-1 gap-3">
                <SectionTitle>{W.history}</SectionTitle>
                <ul className="bg-card shadow-soft divide-y rounded-2xl border">
                  {points.slice().reverse().map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => open({ type: 'weight', entry: (entries ?? []).find((e) => e.id === p.id) })}
                        className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start first:rounded-t-2xl last:rounded-b-2xl">
                        <span className="tnum flex-1 font-semibold">{kg(p.kg)} kg{p.bcs ? ` · ${digits(`${p.bcs}/9`)}` : ''}</span>
                        <span className="text-muted-foreground text-sm">{when(p.at)}</span>
                        <PencilIcon aria-hidden className="text-muted-foreground/60 size-3.5 shrink-0" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
    </div>
  );
}
