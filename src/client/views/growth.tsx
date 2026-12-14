// Growth: WHO percentile chart, measurements, milestones, an age guide, and smart insights.
import { CheckIcon, PencilIcon, PlusIcon, RulerIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ageOf, CHART_CURVES, GROWTH_MAX_MONTHS, percentile, valueAtZ, type Baby, type Entry, type GrowthMeasure,
} from '../../shared/care';
import { ageGuide, MILESTONES } from '../../shared/care-content';
import type { ServerFeatures } from '../../shared/protocol';
import { GrowthChart, type Curve } from '@/components/charts';
import { Empty, PageTitle, SectionTitle, Segmented, TypeIcon } from '@/components/kit';
import { toast } from '@/components/toaster';
import { Button } from '@/components/ui/button';
import { digits, shortDate, useLang, useT } from '@/i18n';
import { deleteEntry, useEntries, useSaveEntry } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';
import { AskBox, InsightCard } from './insights';
import { describe, type SheetTarget } from './log';

const FIELD: Record<GrowthMeasure, 'weightKg' | 'lengthCm' | 'headCm'> = { weight: 'weightKg', length: 'lengthCm', head: 'headCm' };

export function Growth({ s, baby, features, open }: { s: Session; baby: Baby; features: ServerFeatures; open: (t: SheetTarget) => void }) {
  const t = useT();
  const lang = useLang();
  const [measure, setMeasure] = useState<GrowthMeasure>('weight');
  const { entries } = useEntries(baby.id, { all: ['growth', 'milestone'] });
  const age = ageOf(baby.birthDate);
  const growth = (entries ?? []).filter((e) => e.data.type === 'growth').sort((a, b) => a.at - b.at);
  const done = new Map((entries ?? []).filter((e) => e.data.type === 'milestone').map((e) => [(e.data as { key: string }).key, e]));

  const monthsAt = (ts: number) => ageOf(baby.birthDate, ts).exactMonths;
  const field = FIELD[measure];
  const points = growth
    .map((e) => ({ e, months: monthsAt(e.at), value: (e.data as unknown as Record<string, number | undefined>)[field] }))
    .filter((p): p is { e: Entry; months: number; value: number } => p.value !== undefined && p.months <= GROWTH_MAX_MONTHS);
  const unit = t.hub.growth.unit[measure]!;
  const maxMonths = Math.min(GROWTH_MAX_MONTHS, Math.max(6, Math.ceil((Math.max(age.exactMonths, ...points.map((p) => p.months)) + 2) / 3) * 3));

  const curves: Curve[] = useMemo(() => {
    if (!baby.sex) return [];
    return CHART_CURVES.map(({ p, z }) => {
      const pts: { months: number; value: number }[] = [];
      for (let m = 0; m <= maxMonths + 1e-9; m += 0.5) {
        const v = valueAtZ(measure, baby.sex!, m, z);
        if (v !== null) pts.push({ months: m, value: v });
      }
      return { p, points: pts };
    });
  }, [baby.sex, measure, maxMonths]);

  const latest = points[points.length - 1];
  const pct = latest && baby.sex ? percentile(measure, baby.sex, latest.months, latest.value) : null;
  const measureName = t.hub.growth[measure];

  return (
    <div className="grid gap-6">
      <PageTitle title={t.hub.growth.title} sub={baby.name} action={<Button onClick={() => open({ type: 'growth' })}><PlusIcon /> {t.hub.growth.add}</Button>} />

      <section className="bg-card shadow-soft grid gap-4 rounded-2xl border p-5">
        <Segmented label={t.hub.growth.title} value={measure} onChange={setMeasure} options={[
          { value: 'weight', label: t.hub.growth.weight }, { value: 'length', label: t.hub.growth.length }, { value: 'head', label: t.hub.growth.head },
        ]} />
        {latest ? (
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-muted-foreground text-sm font-semibold">{t.hub.growth.latest} · {shortDate(new Date(latest.e.at))}</p>
              <p className="text-3xl font-extrabold tracking-tight">{digits(latest.value)} <span className="text-muted-foreground text-lg font-semibold">{unit}</span></p>
            </div>
            {pct !== null && <span className="bg-growth/12 text-foreground rounded-full px-3 py-1 text-sm font-bold">{digits(t.hub.growth.percentile(pct))}</span>}
          </div>
        ) : null}
        {!baby.sex ? (
          <p className="bg-muted text-muted-foreground rounded-xl p-4 text-sm">{t.hub.growth.noSex} <a href="#settings/babies" className="text-primary font-bold hover:underline">{t.hub.settings.editBaby}</a></p>
        ) : age.exactMonths > GROWTH_MAX_MONTHS + 1 && !points.length ? (
          <p className="text-muted-foreground text-sm">{t.hub.growth.over}</p>
        ) : (
          <>
            <GrowthChart
              curves={curves} unit={unit} maxMonths={maxMonths} title={t.hub.growth.pctAria(measureName)}
              ageLabel={(m) => t.age(Math.floor(m))}
              points={points.map((p) => ({
                months: p.months, value: p.value,
                tip: `${digits(p.value)} ${unit} · ${t.age(Math.floor(p.months))}${baby.sex ? ` · ${digits(t.hub.growth.percentile(percentile(measure, baby.sex, p.months, p.value) ?? 0))}` : ''}`,
              }))}
            />
            <p className="text-muted-foreground text-center text-xs">{t.hub.growth.ageAxis}</p>
          </>
        )}
        <p className="text-muted-foreground text-xs leading-relaxed">{t.hub.growth.chartNote}</p>
      </section>

      <section className="grid gap-3">
        <SectionTitle>{t.hub.growth.history}</SectionTitle>
        {entries && !growth.length ? (
          <Empty icon={<RulerIcon />} title={t.hub.growth.none} action={<Button onClick={() => open({ type: 'growth' })}><PlusIcon /> {t.hub.growth.add}</Button>} />
        ) : (
          <ol className="bg-card shadow-soft divide-y rounded-2xl border">
            {growth.slice().reverse().map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => open({ type: 'growth', entry: e })} className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start first:rounded-t-2xl last:rounded-b-2xl">
                  <TypeIcon type="growth" size="sm" />
                  <span className="flex-1 font-semibold">{digits(describe(e, t))}</span>
                  <span className="text-muted-foreground text-sm">{shortDate(new Date(e.at))}</span>
                  <PencilIcon aria-hidden className="text-muted-foreground/60 size-3.5 shrink-0" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <InsightCard s={s} baby={baby} features={features} />
      <AskBox s={s} baby={baby} features={features} />

      <section className="bg-card shadow-soft grid gap-3 rounded-2xl border p-5">
        <h2 className="text-lg font-bold tracking-tight">{t.hub.growth.thisMonth}</h2>
        <ul className="grid gap-2">
          {ageGuide(age.months)[lang].map((x) => <li key={x} className="flex gap-2.5"><span className="bg-growth mt-2 size-1.5 shrink-0 rounded-full" />{x}</li>)}
        </ul>
      </section>

      <Milestones baby={baby} done={done} months={age.exactMonths} />
    </div>
  );
}

function Milestones({ baby, done, months }: { baby: Baby; done: Map<string, Entry>; months: number }) {
  const t = useT();
  const lang = useLang();
  const save = useSaveEntry();
  const [busy, setBusy] = useState<string | null>(null);
  // The groups around the baby's age: the last one reached and the next two.
  const firstAhead = MILESTONES.findIndex((g) => g.months > months);
  const start = firstAhead === -1 ? MILESTONES.length - 2 : Math.max(0, firstAhead - 1);
  const groups = MILESTONES.slice(start, start + 3);
  const toggle = async (key: string) => {
    setBusy(key);
    try {
      const e = done.get(key);
      if (e) await deleteEntry(e.id);
      else await save({ babyId: baby.id, at: Date.now(), end: null, data: { type: 'milestone', key } });
    } catch (ex) { toast.error(errorText(ex)); }
    setBusy(null);
  };
  return (
    <section className="grid gap-3">
      <SectionTitle>{t.hub.growth.milestones}</SectionTitle>
      <p className="text-muted-foreground -mt-2 text-sm">{t.hub.growth.milestonesNote}</p>
      {groups.map((g) => (
        <div key={g.months} className="bg-card shadow-soft rounded-2xl border">
          <h3 className="border-b px-4 py-3 font-bold">{t.hub.growth.byAge(t.age(g.months))}</h3>
          <ul className="divide-y">
            {g.items.map((m) => {
              const e = done.get(m.key);
              return (
                <li key={m.key}>
                  <button
                    type="button" disabled={busy === m.key} onClick={() => void toggle(m.key)} aria-pressed={!!e}
                    className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start transition-colors"
                  >
                    <span className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors', e ? 'border-milestone bg-milestone text-white' : 'border-input')}>
                      {e && <CheckIcon className="size-3.5" strokeWidth={3} />}
                    </span>
                    <span className="flex-1">
                      <span className={cn('block', e && 'text-muted-foreground')}>{m[lang]}</span>
                      <span className="text-muted-foreground text-xs">{t.hub.growth.areas[m.area]}{e ? ` · ${shortDate(new Date(e.at))}` : ''}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
