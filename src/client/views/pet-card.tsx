// The sitter and emergency card: one page to give a sitter, a kennel or an emergency vet.
import { CheckIcon, CopyIcon, PrinterIcon, ShareIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Baby } from '../../shared/care';
import { shotStatuses, weightPoints } from '../../shared/pets';
import { PageTitle } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { digits, useLang, useT } from '@/i18n';
import { useEntries, usePlans } from '@/lib/care-store';
import { useNow } from '@/lib/hooks';
import { sitterCard } from '@/lib/pet-view';
import { Chip } from '@/components/form-fields';

export function PetCard({ baby }: { baby: Baby }) {
  const t = useT();
  const lang = useLang();
  const C = t.hub.pets.card;
  const now = useNow(60_000);
  const [permission, setPermission] = useState(false);
  const [copied, setCopied] = useState(false);
  const { entries: shots } = useEntries(baby.id, { all: ['shot'] });
  const { entries: weights } = useEntries(baby.id, { all: ['weight'] });
  const { plans } = usePlans(baby.id);
  const species = baby.pet?.species ?? 'other';

  const card = useMemo(() => sitterCard({
    pet: baby, weightKg: weightPoints(weights ?? []).at(-1)?.kg, plans: plans ?? [], shots: shotStatuses(species, shots ?? [], now), permission, now,
  }, t, lang, (x) => digits(x)), [baby, weights, plans, shots, species, permission, now, t, lang]);

  const share = async () => {
    try { await navigator.share({ title: card.title, text: card.text }); } catch { /* closed without sharing */ }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(card.text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard not allowed */ }
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="print:hidden grid grid-cols-1 gap-5">
        <Button variant="ghost" size="sm" className="w-fit" asChild><a href="#health">← {t.common.back}</a></Button>
        <PageTitle title={C.title(baby.name)} sub={C.hint} />
        <div className="flex flex-wrap items-center gap-2">
          <Chip on={permission} onClick={() => setPermission(!permission)}>{C.permissionToggle(baby.name)}</Chip>
        </div>
        <div className="flex flex-wrap gap-2">
          {typeof navigator.share === 'function' && <Button onClick={() => void share()}><ShareIcon /> {C.share}</Button>}
          <Button variant="secondary" onClick={() => void copy()}>{copied ? <CheckIcon /> : <CopyIcon />} {copied ? C.copied : C.copy}</Button>
          <Button variant="secondary" onClick={() => window.print()}><PrinterIcon /> {C.print}</Button>
        </div>
      </div>
      <article className="bg-card shadow-soft grid grid-cols-1 gap-5 rounded-2xl border p-6 print:border-0 print:p-0 print:shadow-none">
        <h2 className="text-2xl font-extrabold">{card.title}</h2>
        {card.sections.length ? card.sections.map((s) => (
          <section key={s.title} className="grid grid-cols-1 gap-1.5">
            <h3 className="text-muted-foreground text-xs font-bold tracking-wide uppercase">{s.title}</h3>
            {s.lines.map((line, i) => <p key={i} className="whitespace-pre-wrap">{line}</p>)}
          </section>
        )) : <p className="text-muted-foreground">{C.empty}</p>}
      </article>
    </div>
  );
}
