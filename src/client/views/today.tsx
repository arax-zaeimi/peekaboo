// Today: what's happening now, one-tap logging, today's totals, the week, and the timeline of any day.
// Each parent picks which of these show on their phone, and in which order.
import { BarChart3Icon, ChevronLeftIcon, ChevronRightIcon, MoonIcon, PencilIcon, PlusIcon, ShieldCheckIcon, SlidersHorizontalIcon, SquareIcon, SunIcon, SyringeIcon } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ageOf, isTimed, sleepNeed, summarize, totalsOf, wakeWindow, type Baby, type Entry, type EntryType } from '../../shared/care';
import type { ServerFeatures } from '../../shared/protocol';
import { ColumnChart } from '@/components/charts';
import { Segmented, SectionTitle, TypeIcon, TYPE_DOT } from '@/components/kit';
import { TotalTiles } from '@/components/totals';
import { Button } from '@/components/ui/button';
import { clock, digits, Rich, shortDate, timeOfDay, useLang, useT } from '@/i18n';
import { useEntries, useSaveEntry } from '@/lib/care-store';
import { useHomeLayout, type Gadget } from '@/lib/home';
import { useNow } from '@/lib/hooks';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';
import { nextVisit, vaccinePlan } from '@/lib/vaccines';
import { Customize } from './customize';
import { InsightCard } from './insights';
import { describe, sideName, stopTimer, type SheetTarget } from './log';

const DAY = 86_400_000;
const startOfDay = (ts: number) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function Today({ s, baby, features, open, more }: { s: Session; baby: Baby; features: ServerFeatures; open: (t: SheetTarget) => void; more: () => void }) {
  const t = useT();
  const now = useNow(15_000);
  const today = startOfDay(now);
  // The window only moves at midnight, so it doesn't refetch every tick.
  const from = today - 6 * DAY, to = today + 2 * DAY;
  const { entries } = useEntries(baby.id, { from, to });
  const { entries: given } = useEntries(baby.id, { all: ['vaccine'] });
  const save = useSaveEntry();
  const age = ageOf(baby.birthDate, now);
  const [layout, setLayout] = useHomeLayout();
  const [customizing, setCustomizing] = useState(false);

  const list = entries ?? [];
  const running = list.filter((e) => e.end === null && isTimed(e.data));
  const runningSleep = running.find((e) => e.data.type === 'sleep');
  const lastOf = (type: EntryType, pred: (e: Entry) => boolean = () => true) => list.filter((e) => e.data.type === type && pred(e)).sort((a, b) => b.at - a.at)[0];
  const lastFeed = lastOf('feed');
  const lastDiaper = lastOf('diaper');
  const lastSleep = lastOf('sleep', (e) => e.end !== null);
  const awakeSince = runningSleep ? null : lastSleep?.end ?? null;

  const todays = list.filter((e) => e.at >= today).sort((a, b) => b.at - a.at);
  const week = summarize(list, 7, now);
  const ww = wakeWindow(age.months);
  const plan = useMemo(() => vaccinePlan(baby, given ?? [], now), [baby, given, now]);
  const visit = nextVisit(plan);

  const toggleSleep = async () => {
    if (runningSleep) await stopTimer(save, runningSleep);
    else open({ type: 'sleep' });
  };

  const gadgets: Record<Gadget, ReactNode> = {
    quick: (
      <section aria-label={t.hub.today.quick} className="grid grid-cols-4 gap-2">
        <Quick type="feed" label={t.hub.types.feed!} onClick={() => open({ type: 'feed' })} />
        <Quick type="sleep" label={runningSleep ? t.hub.today.stop : t.hub.types.sleep!} onClick={() => void toggleSleep()} active={!!runningSleep} />
        <Quick type="diaper" label={t.hub.types.diaper!} onClick={() => open({ type: 'diaper' })} />
        <button type="button" onClick={more}
          className="bg-card shadow-soft focus-visible:ring-ring/50 flex flex-col items-center gap-2 rounded-2xl border px-1 py-3.5 text-sm font-bold transition-all outline-none hover:-translate-y-0.5 focus-visible:ring-[3px]">
          <span className="bg-primary text-primary-foreground grid size-10 place-items-center rounded-xl"><PlusIcon className="size-5" /></span>
          {t.hub.today.more}
        </button>
      </section>
    ),
    since: (
      <section className="grid grid-cols-3 gap-2">
        <Since label={t.hub.today.lastFeed} at={lastFeed?.at ?? null} now={now} detail={lastFeed ? describe(lastFeed, t) : undefined} tone="feed"
          onClick={lastFeed ? () => open({ type: 'feed', entry: lastFeed }) : undefined} />
        <Since
          label={runningSleep ? t.hub.today.asleep : t.hub.today.awake}
          at={runningSleep ? runningSleep.at : awakeSince} now={now} raw tone="sleep"
        />
        <Since label={t.hub.today.lastDiaper} at={lastDiaper?.at ?? null} now={now} detail={lastDiaper ? describe(lastDiaper, t) : undefined} tone="diaper"
          onClick={lastDiaper ? () => open({ type: 'diaper', entry: lastDiaper }) : undefined} />
      </section>
    ),
    totals: (
      <section className="grid gap-3">
        <SectionTitle action={<Button size="sm" variant="ghost" asChild><a href="#reports"><BarChart3Icon /> {t.hub.today.seeReports}</a></Button>}>{t.hub.today.totals}</SectionTitle>
        <TotalTiles totals={totalsOf(todays)} hidden={layout.hiddenTiles} />
      </section>
    ),
    nap: !runningSleep && awakeSince && age.months < 24 ? (
      <div className="bg-sleep/8 border-sleep/20 flex items-start gap-3 rounded-2xl border p-4">
        <span className="bg-sleep/15 text-sleep grid size-10 shrink-0 place-items-center rounded-xl"><MoonIcon className="size-5" /></span>
        <div className="grid gap-0.5">
          <p><Rich text={t.hub.today.napHint(timeOfDay(new Date(awakeSince + ww.min * 60_000)) + '–' + timeOfDay(new Date(awakeSince + ww.max * 60_000)))} /></p>
          <p className="text-muted-foreground text-sm">{now > awakeSince + ww.min * 60_000 ? t.hub.today.napDue : t.hub.today.napWhy(ww.min, ww.max)}</p>
        </div>
      </div>
    ) : null,
    vaccine: visit && (visit.status === 'due' || visit.status === 'overdue' || visit.date.getTime() - now < 21 * DAY) ? (
      <a href="#health" className={cn('flex items-center gap-3 rounded-2xl border p-4 transition-colors', visit.status === 'overdue' ? 'border-health/40 bg-health/8' : 'bg-card shadow-soft hover:bg-accent')}>
        <span className="bg-health/12 text-health grid size-10 shrink-0 place-items-center rounded-xl"><SyringeIcon className="size-5" /></span>
        <span className="flex-1">
          <span className="block font-bold">{visit.status === 'upcoming' ? t.hub.today.vaccineDue(shortDate(visit.date)) : t.hub.today.vaccineOverdue}</span>
          <span className="text-muted-foreground text-sm">{t.hub.health.at(visit.months)}</span>
        </span>
        <span className="text-primary text-sm font-bold">{t.hub.today.vaccineOpen}</span>
      </a>
    ) : null,
    insight: <InsightCard s={s} baby={baby} features={features} compact />,
    week: <WeekCard week={week} months={age.months} />,
    timeline: <Timeline baby={baby} today={today} todays={entries === null ? null : todays} open={open} />,
  };

  return (
    <div className="grid gap-6">
      <header className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <p className="text-muted-foreground font-semibold">{t.hub.today.greeting(new Date(now).getHours())}</p>
          <h1 className="text-[1.9rem] leading-tight font-extrabold tracking-tight">{baby.name}</h1>
          <p className="text-muted-foreground">{age.days === 0 ? t.hub.today.bornToday : t.hub.today.born(ageText(t, age))}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setCustomizing(true)}><SlidersHorizontalIcon /> {t.hub.home.button}</Button>
      </header>

      {running.map((e) => <TimerCard key={e.id} e={e} now={now} onStop={() => void stopTimer(save, e)} onEdit={() => open({ type: e.data.type, entry: e })} />)}

      {layout.order.filter((g) => !layout.hidden.includes(g)).map((g) => <Fragment key={g}>{gadgets[g]}</Fragment>)}

      <p className="text-muted-foreground flex items-center justify-center gap-2 text-xs"><ShieldCheckIcon className="size-4" /> {t.hub.auth.privacy}</p>
      <Customize open={customizing} onOpenChange={setCustomizing} layout={layout} onChange={setLayout} />
    </div>
  );
}

function ageText(t: ReturnType<typeof useT>, a: ReturnType<typeof ageOf>): string {
  if (a.months === 0) return a.weeks ? `${digits(a.weeks)} ${t.dir === 'rtl' ? 'هفته' : a.weeks === 1 ? 'week' : 'weeks'}` : `${digits(a.days)} ${t.dir === 'rtl' ? 'روز' : a.days === 1 ? 'day' : 'days'}`;
  return t.age(a.months);
}

function Quick({ type, label, onClick, active }: { type: EntryType; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={cn('bg-card shadow-soft focus-visible:ring-ring/50 flex flex-col items-center gap-2 rounded-2xl border px-1 py-3.5 text-sm font-bold transition-all outline-none hover:-translate-y-0.5 focus-visible:ring-[3px] active:translate-y-0',
        active && 'border-sleep bg-sleep/10')}>
      {active ? <span className="bg-sleep grid size-10 place-items-center rounded-xl text-white"><SquareIcon className="size-4 fill-current" /></span> : <TypeIcon type={type} />}
      {label}
    </button>
  );
}

/** "Last feed" and friends. Tapping one opens that record to change it. */
function Since({ label, at, now, detail, raw, tone, onClick }: { label: string; at: number | null; now: number; detail?: string; raw?: boolean; tone: EntryType; onClick?: () => void }) {
  const t = useT();
  const mins = at ? Math.max(0, Math.round((now - at) / 60_000)) : 0;
  const body = (
    <>
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold"><span className={cn('size-1.5 rounded-full', TYPE_DOT[tone])} />{label}</span>
      <span className="tnum text-lg leading-tight font-extrabold tracking-tight">{at ? digits(raw ? t.hub.dur(mins) : t.hub.today.ago(t.hub.dur(mins))) : t.hub.today.noneYet}</span>
      {detail && <span className="text-muted-foreground truncate text-xs">{detail}</span>}
    </>
  );
  const box = 'bg-card shadow-soft flex min-w-0 flex-col gap-1 rounded-2xl border p-3.5 text-start';
  return onClick
    ? <button type="button" onClick={onClick} className={cn(box, 'hover:bg-accent/60 focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-[3px]')}>{body}</button>
    : <div className={box}>{body}</div>;
}

/** Every record of one day, newest first. Arrows step back through earlier days, so any record can be found and changed. */
function Timeline({ baby, today, todays, open }: { baby: Baby; today: number; todays: Entry[] | null; open: (t: SheetTarget) => void }) {
  const t = useT();
  const lang = useLang();
  const [day, setDay] = useState(today);
  // Follow midnight when the parent is looking at today.
  const [seen, setSeen] = useState(today);
  useEffect(() => { if (seen !== today) { if (day === seen) setDay(today); setSeen(today); } }, [today, seen, day]);
  const isToday = day >= today;
  // Today's records come from the page; earlier days are fetched when shown.
  const past = useEntries(isToday ? undefined : baby.id, { from: day, to: dayAfter(day) });
  const list = isToday ? todays : past.entries && past.entries.filter((e) => e.at >= day && e.at < dayAfter(day)).sort((a, b) => b.at - a.at);
  const name = isToday ? t.hub.today.todayLabel
    : day === dayBefore(today) ? t.hub.today.yesterdayLabel
      : new Date(day).toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section className="grid gap-3">
      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => open({ type: 'note' })}><PlusIcon /> {t.hub.types.note}</Button>}>{t.hub.today.timeline}</SectionTitle>
      <div className="bg-card shadow-soft flex items-center gap-2 rounded-2xl border p-1.5">
        <Button size="icon" variant="ghost" aria-label={t.hub.today.prevDay} onClick={() => setDay(dayBefore(day))}><ChevronLeftIcon className="flip-rtl" /></Button>
        <p className="flex-1 text-center font-bold" aria-live="polite">{name}</p>
        <Button size="icon" variant="ghost" aria-label={t.hub.today.nextDay} disabled={isToday} onClick={() => setDay(Math.min(today, dayAfter(day)))}><ChevronRightIcon className="flip-rtl" /></Button>
      </div>
      {list === null ? <Skeleton /> : list.length ? (
        <>
          <ol className="bg-card shadow-soft divide-y rounded-2xl border">
            {list.map((e) => <TimelineRow key={e.id} e={e} onClick={() => open({ type: e.data.type, entry: e })} />)}
          </ol>
          <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs"><PencilIcon className="size-3" /> {t.hub.today.editHint}</p>
        </>
      ) : <p className="bg-card text-muted-foreground shadow-soft rounded-2xl border p-5 text-center">{isToday ? t.hub.today.empty : t.hub.today.emptyDay}</p>}
      {!isToday && <Button variant="outline" onClick={() => setDay(today)}>{t.hub.today.backToToday}</Button>}
    </section>
  );
}

// Local days, so the step is right across daylight-saving changes.
function dayBefore(ts: number): number { const d = new Date(ts); d.setDate(d.getDate() - 1); return d.getTime(); }
function dayAfter(ts: number): number { const d = new Date(ts); d.setDate(d.getDate() + 1); return d.getTime(); }

function TimerCard({ e, now, onStop, onEdit }: { e: Entry; now: number; onStop: () => void; onEdit: () => void }) {
  const t = useT();
  const tick = useNow(1000);
  const sleep = e.data.type === 'sleep';
  const secs = Math.max(0, (Math.max(now, tick) - e.at) / 1000);
  return (
    <section className={cn('rise flex items-center gap-4 rounded-2xl p-4 text-white shadow-lg', sleep ? 'bg-[oklch(0.42_0.14_285)]' : 'bg-[oklch(0.6_0.15_50)]')}>
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15">{sleep ? <MoonIcon className="size-5" /> : <SunIcon className="size-5" />}</span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-white/80">
            {sleep ? t.hub.today.sleepingNow : e.data.type === 'feed' && e.data.kind === 'breast' ? t.hub.today.feedingNow(sideName(t, e.data.side)) : describe(e, t)}
          </span>
          <span className="tnum block text-3xl font-extrabold tracking-tight">{clock(secs)}</span>
        </span>
      </button>
      <Button onClick={onStop} size="lg" className="bg-white text-[oklch(0.3_0.05_280)] hover:bg-white/90"><SquareIcon className="size-4 fill-current" /> {t.hub.today.stop}</Button>
    </section>
  );
}

type Metric = 'sleep' | 'feeds' | 'pump' | 'diapers';

function WeekCard({ week, months }: { week: ReturnType<typeof summarize>; months: number }) {
  const t = useT();
  const lang = useLang();
  const [metric, setMetric] = useState<Metric>('sleep');
  const need = sleepNeed(months);
  const label = (day: string) => new Date(day + 'T12:00').toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, { weekday: 'narrow' });
  const full = (day: string) => new Date(day + 'T12:00').toLocaleDateString(lang === 'fa' ? 'fa-IR' : undefined, { weekday: 'long', day: 'numeric', month: 'short' });
  const data = week.map((d) => {
    const v = metric === 'sleep' ? Math.round(d.sleepMin / 6) / 10 : metric === 'feeds' ? d.feeds : metric === 'pump' ? d.pumpMl : d.diapers;
    const shown = metric === 'sleep' ? t.hub.dur(d.sleepMin) : metric === 'pump' ? t.hub.totals.ml(v) : digits(v);
    return { key: d.day, label: label(d.day), value: v, tip: `${full(d.day)}: ${digits(shown)}` };
  });
  const color = metric === 'sleep' ? 'fill-sleep' : metric === 'feeds' ? 'fill-feed' : metric === 'pump' ? 'fill-pump' : 'fill-diaper';
  const title = metric === 'sleep' ? t.hub.today.weekSleep : metric === 'feeds' ? t.hub.today.weekFeeds : metric === 'pump' ? t.hub.reports.pumpChart : t.hub.today.weekDiapers;
  return (
    <section className="bg-card shadow-soft grid gap-4 rounded-2xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight">{t.hub.today.week}</h2>
        <Segmented label={t.hub.today.week} value={metric} onChange={setMetric} className="w-full sm:w-auto" options={[
          { value: 'sleep', label: t.hub.today.sleep }, { value: 'feeds', label: t.hub.today.feeds }, { value: 'pump', label: t.hub.reports.pumpShort }, { value: 'diapers', label: t.hub.today.diapers },
        ]} />
      </div>
      <ColumnChart
        key={metric} data={data} color={color} title={title}
        band={metric === 'sleep' ? need : undefined}
        format={(v) => digits(metric === 'sleep' ? `${v}` : String(Math.round(v)))}
      />
      <p className="text-muted-foreground text-xs">{metric === 'sleep' ? t.hub.today.sleepRange(need.min, need.max) : title}</p>
    </section>
  );
}

function TimelineRow({ e, onClick }: { e: Entry; onClick: () => void }) {
  const t = useT();
  const mins = e.end ? Math.round((e.end - e.at) / 60_000) : null;
  return (
    <li>
      <button type="button" onClick={onClick} className="hover:bg-accent/60 flex w-full items-center gap-3 px-4 py-3 text-start transition-colors first:rounded-t-2xl last:rounded-b-2xl">
        <TypeIcon type={e.data.type} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{describe(e, t)}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {mins !== null && isTimed(e.data) ? `${digits(t.hub.dur(mins))} · ` : ''}
            {e.by ? t.hub.log.by(e.by) : ''}
          </span>
        </span>
        <span className="text-muted-foreground tnum text-sm font-semibold">{timeOfDay(new Date(e.at))}</span>
        <PencilIcon aria-hidden className="text-muted-foreground/60 size-3.5 shrink-0" />
      </button>
    </li>
  );
}

function Skeleton() {
  return <div className="bg-muted h-40 animate-pulse rounded-2xl" />;
}

