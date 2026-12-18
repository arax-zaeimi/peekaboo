// Smart insights: off until a parent turns them on (with a plain-language note on what is sent).
import { AlertTriangleIcon, Loader2Icon, RefreshCwIcon, SendIcon, SparklesIcon } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ageOf, isPet, type Baby, type Insight } from '../../shared/care';
import type { ServerFeatures } from '../../shared/protocol';
import { toast } from '@/components/toaster';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useLang, useT } from '@/i18n';
import { api } from '@/lib/api';
import { useBabies } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';

/** The words for a baby, or for a pet: a pet's own text replaces what differs. */
function useInsightText(baby?: Baby) {
  const t = useT();
  return baby && isPet(baby) ? { ...t.hub.insights, ...t.hub.pets.insights } : t.hub.insights;
}

function Shell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn('relative overflow-hidden rounded-2xl border bg-gradient-to-br from-[oklch(0.97_0.03_285)] to-card p-5 shadow-soft dark:from-[oklch(0.25_0.05_285)]', className)}>{children}</section>;
}

function Head({ baby, action }: { baby: Baby; action?: React.ReactNode }) {
  const t = useT();
  const I = useInsightText(baby);
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="bg-sleep/15 text-sleep grid size-10 place-items-center rounded-xl"><SparklesIcon className="size-5" /></span>
        <div>
          <h2 className="font-bold tracking-tight">{I.title}</h2>
          <p className="text-muted-foreground text-sm">{I.sub(t.age(ageOf(baby.birthDate).months))}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

/** Asks a parent to turn insights on, saying exactly what would be shared. */
export function InsightOffer({ s, features, baby }: { s: Session; features: ServerFeatures; baby?: Baby }) {
  const t = useT();
  const I = useInsightText(baby);
  const { babies } = useBabies();
  const [busy, setBusy] = useState(false);
  const settings = s.me.settings;
  if (!settings) return null;
  if (!features.ai) return <p className="text-muted-foreground text-sm">{I.notSetUp}</p>;
  const turnOn = async () => {
    setBusy(true);
    try { await api.saveSettings({ ...settings, ai: true }); await s.refresh(); }
    catch (e) { toast.error(errorText(e)); }
    setBusy(false);
  };
  return (
    <div className="grid gap-3">
      <ul className="text-muted-foreground grid list-disc gap-1.5 ps-5 text-sm">
        {I.consent.map((c) => <li key={c}>{c}</li>)}
        {!baby && babies?.some(isPet) && <li>{t.hub.pets.insights.consentPets}</li>}
      </ul>
      <Button onClick={() => void turnOn()} disabled={busy} className="justify-self-start"><SparklesIcon /> {I.turnOn}</Button>
    </div>
  );
}

/** Today's insights for a baby. The server keeps one per day, so opening this again costs nothing. */
export function InsightCard({ s, baby, features, compact }: { s: Session; baby: Baby; features: ServerFeatures; compact?: boolean }) {
  const t = useT();
  const I = useInsightText(baby);
  const lang = useLang();
  const on = !!s.me.settings?.ai && features.ai;
  const [insight, setInsight] = useState<Insight | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async (refresh = false) => {
    setBusy(true);
    setErr('');
    try { setInsight((await api.makeInsight(baby.id, lang, refresh)).insight); }
    catch (e) { setErr(errorText(e)); }
    setBusy(false);
  };
  useEffect(() => { setInsight(null); if (on) void load(); }, [baby.id, lang, on]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!features.ai && compact) return null;
  if (!on) {
    if (compact) return null;
    return (
      <Shell>
        <div className="grid gap-4">
          <Head baby={baby} />
          <p>{I.offBody}</p>
          <InsightOffer s={s} features={features} baby={baby} />
        </div>
      </Shell>
    );
  }

  const groups = insight ? ([
    ['now', insight.now], ['next', insight.next], ['patterns', insight.patterns], ['watch', insight.watch],
  ] as const).filter(([, items]) => items.length && !(compact && items === insight.watch)) : [];

  return (
    <Shell>
      <div className="grid gap-4">
        <Head baby={baby} action={!compact && insight && (
          <Button variant="ghost" size="sm" onClick={() => void load(true)} disabled={busy} aria-label={I.refresh}>
            <RefreshCwIcon className={cn(busy && 'animate-spin')} />
          </Button>
        )} />
        {busy && !insight && <p className="text-muted-foreground flex items-center gap-2"><Loader2Icon className="size-4 animate-spin" /> {I.thinking}</p>}
        {err && <Alert variant="warning"><AlertDescription>{err}</AlertDescription></Alert>}
        {err && !insight && <Button variant="outline" onClick={() => void load()} className="justify-self-start">{I.get}</Button>}
        {insight && (
          <div className={cn('grid gap-4', !compact && 'sm:grid-cols-2')}>
            {(compact ? groups.slice(0, 2) : groups).map(([k, items]) => (
              <div key={k} className={cn('grid content-start gap-1.5', k === 'watch' && 'bg-health/8 rounded-xl p-3')}>
                <h3 className={cn('flex items-center gap-1.5 text-xs font-bold tracking-wide uppercase', k === 'watch' ? 'text-health' : 'text-muted-foreground')}>
                  {k === 'watch' && <AlertTriangleIcon className="size-3.5" />}{I[k]}
                </h3>
                <ul className="grid gap-1.5">
                  {(compact ? items.slice(0, 2) : items).map((x, i) => <li key={i} className="flex gap-2 text-[0.95rem] leading-snug"><span className="bg-sleep mt-2 size-1.5 shrink-0 rounded-full" />{x}</li>)}
                </ul>
              </div>
            ))}
          </div>
        )}
        {insight && (
          <p className="text-muted-foreground text-xs">
            {compact ? <a href={isPet(baby) ? '#health' : '#growth'} className="text-primary font-bold hover:underline">{isPet(baby) ? t.hub.pets.nav.health : t.hub.nav.growth} →</a> : <>{I.disclaimer} · {I.by(insight.provider)}</>}
          </p>
        )}
      </div>
    </Shell>
  );
}

export function AskBox({ s, baby, features }: { s: Session; baby: Baby; features: ServerFeatures }) {
  const I = useInsightText(baby);
  const lang = useLang();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ q: string; answer: string; urgent: boolean } | null>(null);
  if (!s.me.settings?.ai || !features.ai) return null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (q.trim().length < 3) return;
    setBusy(true);
    try { const r = await api.ask(baby.id, lang, q.trim()); setAnswer({ q: q.trim(), ...r }); setQ(''); }
    catch (ex) { toast.error(errorText(ex)); }
    setBusy(false);
  };
  return (
    <section className="bg-card shadow-soft grid gap-4 rounded-2xl border p-5">
      <h2 className="font-bold tracking-tight">{I.ask}</h2>
      <form onSubmit={submit} className="flex gap-2">
        <input
          value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder={I.askPlaceholder} aria-label={I.ask}
          className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 h-12 min-w-0 flex-1 rounded-xl border px-3.5 text-base outline-none focus-visible:ring-[3px]"
        />
        <Button type="submit" size="lg" disabled={busy || q.trim().length < 3} aria-label={I.askButton}>
          {busy ? <Loader2Icon className="animate-spin" /> : <SendIcon className="flip-rtl" />}
        </Button>
      </form>
      <p className="text-muted-foreground text-xs">{I.askNote}</p>
      {answer && (
        <div className="rise grid gap-3">
          <p className="text-muted-foreground text-sm font-semibold">“{answer.q}”</p>
          {answer.urgent && <Alert variant="destructive"><AlertTriangleIcon /><AlertDescription>{I.urgent}</AlertDescription></Alert>}
          <p className="leading-relaxed whitespace-pre-line">{answer.answer}</p>
          <p className="text-muted-foreground text-xs">{I.disclaimer}</p>
        </div>
      )}
    </section>
  );
}
