// Health: the province's vaccine schedule (with calendar reminders), medicine and temperature.
import { CalendarPlusIcon, CheckIcon, ExternalLinkIcon, PencilIcon, PillIcon, SyringeIcon, ThermometerIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Baby, Entry } from '../../shared/care';
import { PROVINCE_NAMES, SCHEDULE_SOURCE, VACCINE_NAMES } from '../../shared/care-content';
import { Empty, PageTitle, SectionTitle, TypeIcon } from '@/components/kit';
import { toast } from '@/components/toaster';
import { Button } from '@/components/ui/button';
import { digits, shortDate, timeAgo, useLang, useT } from '@/i18n';
import { deleteEntry, useEntries, useSaveEntry } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { cn } from '@/lib/utils';
import { download, vaccineCalendar, vaccinePlan, type PlannedVisit } from '@/lib/vaccines';
import { describe, type SheetTarget } from './log';

export function Health({ baby, open }: { baby: Baby; open: (t: SheetTarget) => void }) {
  const t = useT();
  const lang = useLang();
  const { entries } = useEntries(baby.id, { all: ['vaccine', 'med', 'temp'] });
  const save = useSaveEntry();
  const [busy, setBusy] = useState<string | null>(null);
  const list = entries ?? [];
  const plan = useMemo(() => vaccinePlan(baby, list), [baby, list]);
  const names = (v: PlannedVisit) => v.vaccines.map((x) => VACCINE_NAMES[x]?.[lang] ?? x);

  const toggle = async (v: PlannedVisit) => {
    setBusy(v.key);
    try {
      if (v.given) await deleteEntry(v.given.id);
      else await save({ babyId: baby.id, at: Date.now(), end: null, data: { type: 'vaccine', key: v.key } });
    } catch (e) { toast.error(errorText(e)); }
    setBusy(null);
  };

  const calendar = () => {
    const ics = vaccineCalendar(plan, t.hub.health.calendarTitle(baby.name), (v) => t.hub.health.calendarBody(names(v).join(', ')));
    download(ics, 'peekaboo-vaccines.ics', 'text/calendar');
  };

  // The latest dose of each medicine, and the latest temperature.
  const meds = new Map<string, Entry>();
  for (const e of list.filter((x) => x.data.type === 'med').sort((a, b) => b.at - a.at)) {
    const name = (e.data as { name: string }).name.trim().toLowerCase();
    if (!meds.has(name)) meds.set(name, e);
  }
  const lastTemp = list.filter((x) => x.data.type === 'temp').sort((a, b) => b.at - a.at)[0];

  return (
    <div className="grid gap-6">
      <PageTitle title={t.hub.health.title} sub={baby.name} />

      <section className="grid gap-3">
        <SectionTitle>{t.hub.health.vaccines}</SectionTitle>
        {!baby.province ? (
          <Empty icon={<SyringeIcon />} title={t.hub.health.pickProvince} action={<Button asChild><a href="#settings/babies">{t.hub.health.setProvince}</a></Button>} />
        ) : (
          <>
            <p className="text-muted-foreground -mt-2 text-sm">{t.hub.health.scheduleFor(PROVINCE_NAMES[baby.province][lang])}</p>
            {plan.some((v) => v.status !== 'given') && (
              <div className="bg-card shadow-soft grid gap-2 rounded-2xl border p-4">
                <Button size="lg" variant="outline" onClick={calendar}><CalendarPlusIcon /> {t.hub.health.calendar}</Button>
                <p className="text-muted-foreground text-xs">{t.hub.health.calendarHelp}</p>
              </div>
            )}
            <ol className="relative grid gap-3">
              {plan.map((v) => (
                <li key={v.key} className={cn('bg-card shadow-soft grid gap-3 rounded-2xl border p-4',
                  v.status === 'overdue' && 'border-health/50', v.status === 'due' && 'border-primary/50')}>
                  <div className="flex items-start gap-3">
                    <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl',
                      v.status === 'given' ? 'bg-success/15 text-success' : v.status === 'overdue' ? 'bg-health/12 text-health' : 'bg-secondary text-secondary-foreground')}>
                      {v.status === 'given' ? <CheckIcon className="size-5" /> : <SyringeIcon className="size-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="font-bold">{digits(t.hub.health.at(v.months))}</h3>
                        <StatusPill v={v} />
                      </div>
                      <ul className="text-muted-foreground mt-1 grid gap-0.5 text-sm">
                        {names(v).map((n, i) => <li key={i}>{n}</li>)}
                      </ul>
                    </div>
                  </div>
                  <Button size="sm" variant={v.given ? 'ghost' : v.status === 'upcoming' ? 'outline' : 'default'} className="justify-self-start" disabled={busy === v.key} onClick={() => void toggle(v)}>
                    {v.given ? t.hub.health.undo : t.hub.health.markGiven}
                  </Button>
                </li>
              ))}
            </ol>
            <p className="text-muted-foreground text-xs leading-relaxed">{t.hub.health.alsoAsk}</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {t.hub.health.source}{' '}
              <a href={SCHEDULE_SOURCE.url} target="_blank" rel="noopener noreferrer" className="text-primary inline-flex items-center gap-1 font-bold hover:underline">
                {t.hub.health.sourceLink} <ExternalLinkIcon className="size-3" />
              </a>
            </p>
          </>
        )}
      </section>

      <section className="grid gap-3">
        <SectionTitle>{t.hub.health.meds}</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" variant="outline" onClick={() => open({ type: 'med' })}><PillIcon className="text-health" /> {t.hub.health.logMed}</Button>
          <Button size="lg" variant="outline" onClick={() => open({ type: 'temp' })}><ThermometerIcon className="text-health" /> {t.hub.health.logTemp}</Button>
        </div>
        {meds.size || lastTemp ? (
          <ul className="bg-card shadow-soft divide-y rounded-2xl border">
            {lastTemp && (
              <Row e={lastTemp} onClick={() => open({ type: 'temp', entry: lastTemp })} text={t.hub.health.lastTemp(digits(describe(lastTemp, t)), timeAgo(lastTemp.at))} />
            )}
            {[...meds.values()].map((e) => (
              <Row key={e.id} e={e} onClick={() => open({ type: 'med', entry: e })} text={t.hub.health.lastDose(describe(e, t), timeAgo(e.at))} sub={shortDate(new Date(e.at)) + ' ' + new Date(e.at).toLocaleTimeString(lang === 'fa' ? 'fa-IR' : undefined, { hour: '2-digit', minute: '2-digit' })} />
            ))}
          </ul>
        ) : <p className="text-muted-foreground text-sm">{t.hub.health.noMeds}</p>}
        <p className="text-muted-foreground text-xs leading-relaxed">{t.hub.health.safety}</p>
      </section>
    </div>
  );
}

function StatusPill({ v }: { v: PlannedVisit }) {
  const t = useT();
  const [cls, text] = v.status === 'given' ? ['bg-success/15 text-success', t.hub.health.given(shortDate(new Date(v.given!.at)))]
    : v.status === 'overdue' ? ['bg-health/12 text-health', t.hub.health.overdue]
      : v.status === 'due' ? ['bg-primary/12 text-primary', t.hub.health.due]
        : ['bg-muted text-muted-foreground', t.hub.health.upcoming(shortDate(v.date))];
  return <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold', cls)}>{text}</span>;
}

function Row({ e, text, sub, onClick }: { e: Entry; text: string; sub?: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start first:rounded-t-2xl last:rounded-b-2xl">
        <TypeIcon type={e.data.type} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{text}</span>
          {sub && <span className="text-muted-foreground block text-xs">{sub}</span>}
        </span>
        <PencilIcon aria-hidden className="text-muted-foreground/60 size-3.5 shrink-0" />
      </button>
    </li>
  );
}
