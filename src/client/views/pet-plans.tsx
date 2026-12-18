// A pet's repeating care (medicine, flea and tick, grooming): the list, adding and changing it, and marking a dose done.
import { BugIcon, CheckIcon, PencilIcon, PillIcon, PlusIcon, ScissorsIcon, Trash2Icon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Baby, Entry } from '../../shared/care';
import { planEnded, planNext, type Due, type Plan } from '../../shared/pets';
import { FormFields } from '@/components/form-fields';
import { Confirm, Empty, SectionTitle } from '@/components/kit';
import { toast } from '@/components/toaster';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { digits, shortDate, useLang, useT } from '@/i18n';
import { deletePlan, savePlan, useSaveEntry } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { buildPlan, planDefaults, planFields, planFormFrom, type FormValues } from '@/lib/pet-form';
import { doneEntryFor, dueText, planLine } from '@/lib/pet-view';
import { cn } from '@/lib/utils';

const KIND_ICON = { med: PillIcon, prevent: BugIcon, task: ScissorsIcon } as const;

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Marks a plan done now: logs the dose or the task, and every screen refreshes. */
export function useMarkDone(baby: Baby) {
  const save = useSaveEntry();
  const t = useT();
  return async (plan: Plan) => {
    try { await save({ babyId: baby.id, at: Date.now(), end: null, data: doneEntryFor(plan) }); toast.success(t.hub.pets.plans.saved); }
    catch (e) { toast.error(errorText(e)); }
  };
}

/** Add a plan, or change one. */
export function PlanDialog({ baby, plan, open, onClose }: { baby: Baby; plan?: Plan; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>{open && <PlanForm key={plan?.id ?? 'new'} baby={baby} plan={plan} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function PlanForm({ baby, plan, onClose }: { baby: Baby; plan?: Plan; onClose: () => void }) {
  const t = useT();
  const L = t.hub.pets.plans;
  const [v, setV] = useState<FormValues>(() => (plan ? planFormFrom(plan.data) : planDefaults('med', todayStr())));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const change = (id: string, value: string | boolean | string[]) => {
    // Each kind of care starts from its own sensible schedule.
    if (id === 'kind' && value !== v.kind) setV({ ...planDefaults(value as 'med', String(v.start || todayStr())), name: '' });
    else setV((x) => ({ ...x, [id]: value }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const data = buildPlan(v, t);
    if (!data) { setErr(t.errors.generic); return; }
    setBusy(true);
    setErr('');
    try { await savePlan(baby.id, data, plan?.id); toast.success(L.saved); onClose(); }
    catch (ex) { setErr(errorText(ex)); setBusy(false); }
  };

  const remove = async () => {
    if (!plan) return;
    try { await deletePlan(plan.id); onClose(); } catch (ex) { toast.error(errorText(ex)); }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="grid grid-cols-1 gap-5">
      <DialogHeader className="text-start">
        <DialogTitle>{plan ? L.edit : L.add}</DialogTitle>
        <DialogDescription>{baby.name}</DialogDescription>
      </DialogHeader>
      <FormFields fields={planFields(v, t)} values={v} onChange={change} prefix="plan" />
      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
      <div className="grid grid-cols-1 gap-2">
        <Button size="xl" type="submit" disabled={busy}>{L.save}</Button>
        {plan && (
          <Confirm title={L.deleteTitle} body={L.deleteBody} action={L.delete} onConfirm={remove}>
            <Button variant="ghost" type="button" className="text-destructive"><Trash2Icon /> {L.delete}</Button>
          </Confirm>
        )}
      </div>
    </form>
  );
}

/** One thing due today (or soon) with a button to mark it done. */
export function DueRow({ due, now, onDone, onOpen }: { due: Due; now: number; onDone: () => void; onOpen?: () => void }) {
  const t = useT();
  const lang = useLang();
  const L = t.hub.pets.plans;
  const p = due.plan.data;
  const Icon = KIND_ICON[p.kind];
  const late = due.status === 'overdue';
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', due.status === 'done' ? 'bg-success/15 text-success' : late ? 'bg-health/12 text-health' : 'bg-secondary text-secondary-foreground')}>
        {due.status === 'done' ? <CheckIcon className="size-5" /> : <Icon className="size-5" />}
      </span>
      <button type="button" onClick={onOpen} disabled={!onOpen} className="min-w-0 flex-1 text-start">
        <span className={cn('block truncate font-semibold', due.status === 'done' && 'text-muted-foreground line-through')}>{p.name}{p.dose ? ` · ${p.dose}` : ''}</span>
        <span className={cn('block truncate text-xs', late ? 'text-health font-semibold' : 'text-muted-foreground')}>
          {due.status === 'done' ? dueText(due, t, lang, digits, now) : `${L.status[due.status]} · ${dueText(due, t, lang, digits, now)}`}
        </span>
      </button>
      {due.status !== 'done' && <Button size="sm" variant={late || due.status === 'due' ? 'default' : 'outline'} onClick={onDone}><CheckIcon /> {L.markDone}</Button>}
    </li>
  );
}

/** Every plan of a pet, what it is and when it was last done and is next due. */
export function PlansSection({ baby, plans, doses, now }: { baby: Baby; plans: Plan[] | null; doses: Entry[]; now: number }) {
  const t = useT();
  const lang = useLang();
  const L = t.hub.pets.plans;
  const markDone = useMarkDone(baby);
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const day = (ts: number) => digits(shortDate(new Date(ts), lang));

  return (
    <section className="grid grid-cols-1 gap-3">
      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => setEditing('new')}><PlusIcon /> {L.add}</Button>}>{L.title}</SectionTitle>
      <p className="text-muted-foreground -mt-2 text-sm">{L.intro}</p>
      {plans && !plans.length ? (
        <Empty icon={<PillIcon />} title={L.title} body={L.empty} action={<Button onClick={() => setEditing('new')}><PlusIcon /> {L.add}</Button>} />
      ) : (
        <ul className="bg-card shadow-soft divide-y rounded-2xl border">
          {(plans ?? []).map((p) => {
            const { last, next } = planNext(p, doses, now);
            const Icon = KIND_ICON[p.data.kind];
            const ended = planEnded(p.data, now);
            return (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <span className="bg-secondary text-secondary-foreground grid size-10 shrink-0 place-items-center rounded-xl"><Icon className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.data.name}{p.data.dose ? ` · ${p.data.dose}` : ''}</p>
                  <p className="text-muted-foreground truncate text-xs">{planLine(p.data, t, lang, digits)}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {ended ? L.finished : `${last ? L.last(day(last)) : L.never}${next ? ` · ${L.next(day(next))}` : ''}`}
                  </p>
                </div>
                {!ended && <Button size="sm" variant="outline" onClick={() => void markDone(p)}><CheckIcon /> {L.markDone}</Button>}
                <Button size="icon" variant="ghost" aria-label={L.edit} onClick={() => setEditing(p)}><PencilIcon /></Button>
              </li>
            );
          })}
        </ul>
      )}
      <PlanDialog baby={baby} plan={editing && editing !== 'new' ? editing : undefined} open={!!editing} onClose={() => setEditing(null)} />
    </section>
  );
}
