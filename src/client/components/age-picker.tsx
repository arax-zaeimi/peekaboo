// The baby's age, in months. Changed with − and + buttons only, never by dragging: a slider in a
// page that scrolls changed the age by accident whenever a thumb crossed it.
import { MinusIcon, PencilIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { stageFor } from '../../shared/protocol';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useT } from '@/i18n';

const MAX = 36;
const clamp = (m: number) => Math.max(0, Math.min(MAX, Math.round(m)));

/** − age + , with what the baby screen shows at that age. */
export function AgeStepper({ months, onChange }: { months: number; onChange: (m: number) => void }) {
  const t = useT();
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-3" role="group" aria-label={t.babySetup.ageAria}>
        <Button type="button" variant="outline" size="icon" className="size-12 shrink-0" onClick={() => onChange(clamp(months - 1))} disabled={months <= 0} aria-label={t.babySetup.younger}>
          <MinusIcon />
        </Button>
        <output className="text-primary flex-1 text-center text-2xl font-extrabold" aria-live="polite">{t.age(months)}</output>
        <Button type="button" variant="outline" size="icon" className="size-12 shrink-0" onClick={() => onChange(clamp(months + 1))} disabled={months >= MAX} aria-label={t.babySetup.older}>
          <PlusIcon />
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">{t.stages[stageFor(months).id]!.note}</p>
    </div>
  );
}

/**
 * The age as plain text with a Change button. The age only changes after Save in the box that
 * opens, so nothing on the page can change it while scrolling.
 */
export function AgeSetting({ months, disabled, onSave }: { months: number; disabled?: boolean; onSave: (m: number) => void }) {
  const t = useT();
  const [draft, setDraft] = useState<number | null>(null);
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-extrabold">{t.babySetup.ageTitle}: <span className="text-primary">{t.age(months)}</span></p>
      </div>
      <Button variant="outline" size="sm" disabled={disabled} onClick={() => setDraft(months)}><PencilIcon /> {t.babySetup.changeAge}</Button>
      <Dialog open={draft !== null} onOpenChange={(o) => { if (!o) setDraft(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t.babySetup.ageTitle}</DialogTitle>
            <DialogDescription>{t.babySetup.ageHelp}</DialogDescription>
          </DialogHeader>
          {draft !== null && <AgeStepper months={draft} onChange={setDraft} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>{t.common.cancel}</Button>
            <Button onClick={() => { if (draft !== null && draft !== months) onSave(draft); setDraft(null); }}>{t.common.save}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
