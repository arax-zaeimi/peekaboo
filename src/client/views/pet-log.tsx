// Logging for a pet: a picker of record types and one sheet that draws whichever form the type needs.
import { Trash2Icon, TimerIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { isTimed, type Baby, type EntryType } from '../../shared/care';
import { FormFields } from '@/components/form-fields';
import { Confirm, TypeIcon } from '@/components/kit';
import { toast } from '@/components/toaster';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { t as msg, useT } from '@/i18n';
import { deleteEntry, useSaveEntry } from '@/lib/care-store';
import { errorText } from '@/lib/device';
import { buildPetEntry, petDefaults, petFields, petFormFrom, PET_PICK_TYPES, type FormValues } from '@/lib/pet-form';
import { TimeField, type SheetTarget } from './log';

export function PetLogPicker({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; onPick: (t: EntryType) => void }) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t.hub.nav.log}</DialogTitle><DialogDescription className="sr-only">{t.hub.nav.log}</DialogDescription></DialogHeader>
        <div className="grid grid-cols-4 gap-2">
          {PET_PICK_TYPES.map((type) => (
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

/** Logs a new record for a pet or edits one. A walk can start as a running timer. */
export function PetLogSheet({ baby, target, onClose }: { baby: Baby; target: SheetTarget | null; onClose: () => void }) {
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
  const species = baby.pet?.species ?? 'other';
  const [v, setV] = useState<FormValues>(() => ({ ...petDefaults(type), ...petFormFrom(type, (entry?.data ?? target.preset) as never) }));
  const [at, setAt] = useState(entry?.at ?? Date.now());
  const [end, setEnd] = useState<number | null>(entry ? entry.end : type === 'walk' ? null : Date.now());
  const [hasEnd, setHasEnd] = useState(entry ? entry.end !== null : false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const timed = isTimed({ type } as never);
  const plan = (entry?.data as { plan?: string } | undefined)?.plan ?? target.plan;
  const title = t.hub.types[type]!;

  const submit = async (e: FormEvent, asTimer = false) => {
    e.preventDefault();
    const data = buildPetEntry(type, v, plan);
    if (!data) { setErr(msg().errors.generic); return; }
    setBusy(true);
    setErr('');
    try {
      const running = timed && (asTimer || !hasEnd);
      await save({ id: entry?.id, babyId: baby.id, at, end: timed ? (running ? null : end ?? Date.now()) : null, data });
      toast.success(running && !entry ? t.hub.log.timerStarted : t.hub.log.saved);
      onClose();
    } catch (ex) { setErr(errorText(ex)); setBusy(false); }
  };

  const remove = async () => {
    if (!entry) return;
    try { await deleteEntry(entry.id); toast(t.hub.log.deleted); onClose(); } catch (ex) { toast.error(errorText(ex)); }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="grid grid-cols-1 gap-5">
      <DialogHeader className="flex-row items-center gap-3 text-start">
        <TypeIcon type={type} />
        <div className="grid grid-cols-1 gap-0.5">
          <DialogTitle>{entry ? t.hub.log.editTitle(title) : t.hub.log.title(title)}</DialogTitle>
          <DialogDescription>{baby.name}</DialogDescription>
        </div>
      </DialogHeader>

      <FormFields fields={petFields(type, v, t, species)} values={v} onChange={(id, value) => setV((x) => ({ ...x, [id]: value }))} prefix="pl" />

      <TimeField id="at" label={timed ? t.hub.log.start : t.hub.log.when} value={at} onChange={setAt} />
      {timed && (entry || hasEnd) && (
        <div className="grid grid-cols-1 gap-2">
          {hasEnd && end !== null ? <TimeField id="end" label={t.hub.log.end} value={end} onChange={setEnd} /> : null}
          {entry && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={!hasEnd} onChange={(e) => { setHasEnd(!e.target.checked); if (e.target.checked) setEnd(null); else setEnd(Math.max(at, Date.now())); }} className="accent-primary size-4" />
              {t.hub.log.stillGoing}
            </label>
          )}
        </div>
      )}

      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}

      <div className="grid grid-cols-1 gap-2">
        {timed && !entry && !hasEnd ? (
          <>
            <Button size="xl" type="button" disabled={busy} onClick={(e) => void submit(e as unknown as FormEvent, true)}><TimerIcon /> {t.hub.pets.log.startWalk}</Button>
            <Button size="lg" variant="outline" type="button" onClick={() => { setHasEnd(true); setEnd(Date.now()); }}>{t.hub.log.end}…</Button>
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
