// Logging: a picker of record types, one sheet per type, and editing or deleting a record.
import { Trash2Icon, TimerIcon } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Baby, Entry, EntryData, EntryType, Side } from '../../shared/care';
import { ageOf } from '../../shared/care';
import { Confirm, Field, Segmented, TypeIcon } from '@/components/kit';
import { toast } from '@/components/toaster';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { digits, t as msg, useT, type Messages } from '@/i18n';
import { deleteEntry, useSaveEntry } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { cn } from '@/lib/utils';

/** Types offered in the log picker, in the order parents reach for them. */
export const PICK_TYPES: EntryType[] = ['feed', 'sleep', 'diaper', 'pump', 'growth', 'temp', 'med', 'note'];

// ---------- wording ----------
export function sideName(t: Messages, s: Side): string { return t.hub.log[s]; }

/** One line describing a record, in the current language. */
export function describe(e: Entry, t: Messages = msg()): string {
  const d = e.data, L = t.hub.log.describe;
  switch (d.type) {
    case 'feed':
      if (d.kind === 'breast') return L.breast(sideName(t, d.side));
      if (d.kind === 'bottle') return L.bottle(d.ml, (d.milk === 'formula' ? t.hub.log.formula : t.hub.log.breastMilk).toLowerCase());
      return L.solids(d.food);
    case 'pump': return L.pump(d.ml);
    case 'sleep': return L.sleep;
    case 'diaper': return L.diaper(d.wet, d.dirty);
    case 'growth': {
      const parts: string[] = [];
      const u = t.hub.growth.unit;
      if (d.weightKg !== undefined) parts.push(`${d.weightKg} ${u.weight}`);
      if (d.lengthCm !== undefined) parts.push(`${d.lengthCm} ${u.length}`);
      if (d.headCm !== undefined) parts.push(`${t.hub.growth.head} ${d.headCm} ${u.head}`);
      return digits(L.growth(parts));
    }
    case 'temp': return L.temp(d.celsius);
    case 'med': return L.med(d.name, d.dose);
    case 'milestone': return t.hub.types.milestone!;
    case 'vaccine': return t.hub.types.vaccine!;
    case 'note': return d.text;
  }
}

// ---------- time inputs ----------
const pad = (x: number) => String(x).padStart(2, '0');
export function toLocalInput(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(v: string): number { return new Date(v).getTime(); }

function TimeField({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (v: number) => void }) {
  const t = useT();
  const set = (ms: number) => onChange(Date.now() - ms);
  return (
    <Field label={label} htmlFor={id}>
      <Input id={id} type="datetime-local" value={toLocalInput(value)} max={toLocalInput(Date.now() + 60_000)} onChange={(e) => { const v = fromLocalInput(e.target.value); if (Number.isFinite(v)) onChange(v); }} required />
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
        {[0, 15, 30, 60].map((m) => (
          <button key={m} type="button" onClick={() => set(m * 60_000)}
            className="bg-muted hover:bg-accent shrink-0 rounded-full px-3 py-1 text-xs font-semibold">
            {m === 0 ? t.hub.log.now : t.hub.log.minutesAgo(m)}
          </button>
        ))}
      </div>
    </Field>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('focus-visible:ring-ring/50 flex h-14 items-center justify-center gap-2 rounded-xl border text-base font-bold transition-all outline-none focus-visible:ring-[3px]',
        on ? 'border-diaper bg-diaper/12 text-diaper' : 'bg-card text-muted-foreground')}>
      {children}
    </button>
  );
}

function num(v: string): number | undefined {
  const x = Number(v.replace(',', '.'));
  return v.trim() && Number.isFinite(x) ? x : undefined;
}

// ---------- the picker ----------
export function LogPicker({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; onPick: (t: EntryType) => void }) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t.hub.nav.log}</DialogTitle><DialogDescription className="sr-only">{t.hub.nav.log}</DialogDescription></DialogHeader>
        <div className="grid grid-cols-4 gap-2">
          {PICK_TYPES.map((type) => (
            <button key={type} type="button" onClick={() => onPick(type)}
              className="hover:bg-accent focus-visible:ring-ring/50 flex flex-col items-center gap-2 rounded-2xl p-2 py-3 text-center text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px]">
              <TypeIcon type={type} size="lg" />
              {t.hub.types[type]}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- one sheet per type ----------
export interface SheetTarget { type: EntryType; entry?: Entry; preset?: Partial<EntryData> }

/** Logs a new record or edits one. Sleep and breastfeeding can start as a running timer. */
export function LogSheet({ baby, target, onClose }: { baby: Baby; target: SheetTarget | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>{target && <SheetBody key={target.entry?.id ?? target.type} baby={baby} target={target} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function SheetBody({ baby, target, onClose }: { baby: Baby; target: SheetTarget; onClose: () => void }) {
  const t = useT();
  const save = useSaveEntry();
  const { type, entry } = target;
  const initial = (entry?.data ?? target.preset ?? {}) as Partial<Record<string, unknown>>;
  const [at, setAt] = useState(entry?.at ?? Date.now());
  const [end, setEnd] = useState<number | null>(entry ? entry.end : type === 'sleep' || type === 'feed' ? null : Date.now());
  const [hasEnd, setHasEnd] = useState(entry ? entry.end !== null : false);
  const [kind, setKind] = useState<'breast' | 'bottle' | 'solids'>((initial.kind as 'breast') ?? 'breast');
  const [side, setSide] = useState<Side>((initial.side as Side) ?? 'left');
  const [ml, setMl] = useState(initial.ml !== undefined ? String(initial.ml) : '');
  const [milk, setMilk] = useState<'breast' | 'formula'>((initial.milk as 'formula') ?? 'breast');
  const [food, setFood] = useState(String(initial.food ?? ''));
  const [wet, setWet] = useState(initial.wet !== undefined ? !!initial.wet : true);
  const [dirty, setDirty] = useState(!!initial.dirty);
  const [weight, setWeight] = useState(initial.weightKg !== undefined ? String(initial.weightKg) : '');
  const [length, setLength] = useState(initial.lengthCm !== undefined ? String(initial.lengthCm) : '');
  const [head, setHead] = useState(initial.headCm !== undefined ? String(initial.headCm) : '');
  const [celsius, setCelsius] = useState(initial.celsius !== undefined ? String(initial.celsius) : '');
  const [medName, setMedName] = useState(String(initial.name ?? ''));
  const [dose, setDose] = useState(String(initial.dose ?? ''));
  const [note, setNote] = useState(String(initial.note ?? ''));
  const [text, setText] = useState(String(initial.text ?? ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const timed = type === 'sleep' || (type === 'feed' && kind === 'breast');
  useEffect(() => { if (timed && hasEnd && end === null) setEnd(Math.max(at, Date.now())); }, [timed, hasEnd]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = (): EntryData | null => {
    const n = note.trim() || undefined;
    switch (type) {
      case 'feed':
        if (kind === 'breast') return { type, kind, side, note: n };
        if (kind === 'bottle') { const v = num(ml); return v ? { type, kind, ml: Math.round(v), milk, note: n } : null; }
        return { type, kind, food: food.trim() || undefined, note: n };
      case 'pump': { const v = num(ml); return v ? { type, ml: Math.round(v), note: n } : null; }
      case 'sleep': return { type, note: n };
      case 'diaper': return wet || dirty ? { type, wet, dirty, note: n } : null;
      case 'growth': {
        const g = { weightKg: num(weight), lengthCm: num(length), headCm: num(head) };
        return g.weightKg !== undefined || g.lengthCm !== undefined || g.headCm !== undefined ? { type, ...g, note: n } : null;
      }
      case 'temp': { const v = num(celsius); return v ? { type, celsius: Math.round(v * 10) / 10, note: n } : null; }
      case 'med': return medName.trim() ? { type, name: medName.trim(), dose: dose.trim() || undefined, note: n } : null;
      case 'note': return text.trim() ? { type, text: text.trim() } : null;
      default: return entry?.data ?? null;
    }
  };

  const submit = async (e: FormEvent, asTimer = false) => {
    e.preventDefault();
    const d = data();
    if (!d) { setErr(msg().errors.generic); return; }
    setBusy(true);
    setErr('');
    try {
      const stillGoing = timed && (asTimer || !hasEnd);
      await save({ id: entry?.id, babyId: baby.id, at, end: timed ? (stillGoing ? null : end ?? Date.now()) : null, data: d });
      toast.success(stillGoing && !entry ? t.hub.log.timerStarted : t.hub.log.saved);
      onClose();
    } catch (ex) { setErr(errorText(ex)); setBusy(false); }
  };

  const remove = async () => {
    if (!entry) return;
    try { await deleteEntry(entry.id); toast(t.hub.log.deleted); onClose(); } catch (ex) { toast.error(errorText(ex)); }
  };

  const months = ageOf(baby.birthDate).exactMonths;
  const temp = num(celsius);
  const fever = type === 'temp' && temp !== undefined && temp >= 38;
  const title = t.hub.types[type]!;

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-5">
      <DialogHeader className="flex-row items-center gap-3 text-start">
        <TypeIcon type={type} />
        <div className="grid gap-0.5">
          <DialogTitle>{entry ? t.hub.log.editTitle(title) : t.hub.log.title(title)}</DialogTitle>
          <DialogDescription>{baby.name}</DialogDescription>
        </div>
      </DialogHeader>

      {type === 'feed' && !entry && (
        <Segmented label={t.hub.types.feed!} value={kind} onChange={setKind} options={[
          { value: 'breast', label: t.hub.log.breast }, { value: 'bottle', label: t.hub.log.bottle }, { value: 'solids', label: t.hub.log.solids },
        ]} />
      )}

      {type === 'feed' && kind === 'breast' && (
        <Segmented label={t.hub.log.breast} value={side} onChange={setSide} options={[
          { value: 'left', label: t.hub.log.left }, { value: 'right', label: t.hub.log.right }, { value: 'both', label: t.hub.log.both },
        ]} />
      )}
      {type === 'feed' && kind === 'bottle' && (
        <>
          <Field label={t.hub.log.amount} htmlFor="ml">
            <Input id="ml" inputMode="numeric" value={ml} onChange={(e) => setMl(e.target.value)} placeholder="120" required />
            <div className="flex gap-1.5">
              {[60, 90, 120, 150, 180].map((v) => (
                <button key={v} type="button" onClick={() => setMl(String(v))} className={cn('flex-1 rounded-lg py-1.5 text-sm font-semibold', ml === String(v) ? 'bg-feed/15 text-feed' : 'bg-muted')}>{v}</button>
              ))}
            </div>
          </Field>
          <Segmented label={t.hub.log.milk} value={milk} onChange={setMilk} options={[
            { value: 'breast', label: t.hub.log.breastMilk }, { value: 'formula', label: t.hub.log.formula },
          ]} />
        </>
      )}
      {type === 'feed' && kind === 'solids' && (
        <Field label={t.hub.log.food} htmlFor="food"><Input id="food" value={food} onChange={(e) => setFood(e.target.value)} placeholder={t.hub.log.foodPlaceholder} maxLength={80} /></Field>
      )}
      {type === 'pump' && (
        <Field label={t.hub.log.amount} htmlFor="ml"><Input id="ml" inputMode="numeric" value={ml} onChange={(e) => setMl(e.target.value)} placeholder="100" required /></Field>
      )}
      {type === 'diaper' && (
        <div className="grid grid-cols-2 gap-2">
          <Toggle on={wet} onClick={() => setWet(!wet)}>💧 {t.hub.log.wet}</Toggle>
          <Toggle on={dirty} onClick={() => setDirty(!dirty)}>💩 {t.hub.log.dirty}</Toggle>
        </div>
      )}
      {type === 'growth' && (
        <div className="grid grid-cols-3 gap-2">
          <Field label={t.hub.log.weight} htmlFor="w"><Input id="w" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="5.4" /></Field>
          <Field label={t.hub.log.length} htmlFor="l"><Input id="l" inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} placeholder="58" /></Field>
          <Field label={t.hub.log.head} htmlFor="h"><Input id="h" inputMode="decimal" value={head} onChange={(e) => setHead(e.target.value)} placeholder="39" /></Field>
        </div>
      )}
      {type === 'temp' && (
        <>
          <Field label={t.hub.log.celsius} htmlFor="c"><Input id="c" inputMode="decimal" value={celsius} onChange={(e) => setCelsius(e.target.value)} placeholder="37.2" required /></Field>
          {fever && <Alert variant={months < 3 ? 'destructive' : 'warning'}><AlertDescription>{months < 3 ? t.hub.log.feverInfant : t.hub.log.fever}</AlertDescription></Alert>}
        </>
      )}
      {type === 'med' && (
        <div className="grid grid-cols-[1fr_8rem] gap-2">
          <Field label={t.hub.log.medName} htmlFor="mn"><Input id="mn" value={medName} onChange={(e) => setMedName(e.target.value)} placeholder={t.hub.log.medPlaceholder} maxLength={60} required /></Field>
          <Field label={t.hub.log.dose} htmlFor="md"><Input id="md" value={dose} onChange={(e) => setDose(e.target.value)} placeholder={t.hub.log.dosePlaceholder} maxLength={40} /></Field>
        </div>
      )}
      {type === 'note' && (
        <Field label={t.hub.log.text} htmlFor="tx">
          <textarea id="tx" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={4} required
            className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-xl border px-3.5 py-3 text-base outline-none focus-visible:ring-[3px]" />
        </Field>
      )}

      <TimeField id="at" label={timed ? t.hub.log.start : t.hub.log.when} value={at} onChange={setAt} />
      {timed && (entry || hasEnd) && (
        <div className="grid gap-2">
          {hasEnd && end !== null
            ? <TimeField id="end" label={t.hub.log.end} value={end} onChange={setEnd} />
            : null}
          {entry && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={!hasEnd} onChange={(e) => setHasEnd(!e.target.checked)} className="accent-primary size-4" />
              {t.hub.log.stillGoing}
            </label>
          )}
        </div>
      )}

      {type !== 'note' && (
        <Field label={t.hub.log.note} htmlFor="note"><Input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
      )}

      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}

      <div className="grid gap-2">
        {timed && !entry && !hasEnd ? (
          <>
            <Button size="xl" type="button" disabled={busy} onClick={(e) => void submit(e as unknown as FormEvent, true)}><TimerIcon /> {t.hub.log.startTimer}</Button>
            <Button size="lg" variant="outline" type="button" onClick={() => setHasEnd(true)}>{t.hub.log.end}…</Button>
          </>
        ) : (
          <Button size="xl" type="submit" disabled={busy}>{busy ? t.hub.log.saving : t.hub.log.save}</Button>
        )}
        {entry && (
          <Confirm title={t.hub.log.deleteTitle} body={t.hub.log.deleteBody} action={t.hub.log.delete} onConfirm={remove}>
            <Button variant="ghost" type="button" className="text-destructive"><Trash2Icon /> {t.hub.log.delete}</Button>
          </Confirm>
        )}
      </div>
    </form>
  );
}

/** Stops a running timer now. */
export async function stopTimer(save: ReturnType<typeof useSaveEntry>, e: Entry): Promise<void> {
  try { await save({ id: e.id, babyId: e.babyId, at: e.at, end: Math.max(e.at, Date.now()), data: e.data }); toast.success(msg().hub.log.saved); }
  catch (ex) { toast.error(errorText(ex)); }
}
