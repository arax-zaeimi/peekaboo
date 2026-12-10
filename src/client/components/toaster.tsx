// Small toast notices, styled like shadcn's Sonner, without injecting styles at runtime (strict CSP).
import { CheckCircle2Icon, InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

type Kind = 'info' | 'success' | 'error';
interface Toast { id: number; text: string; kind: Kind }

let next = 1;
let items: Toast[] = [];
const listeners = new Set<(t: Toast[]) => void>();
const emit = () => listeners.forEach((l) => l(items));

export function toast(text: string, kind: Kind = 'info', ms = 4000): void {
  const t = { id: next++, text, kind };
  items = [...items.slice(-2), t];
  emit();
  setTimeout(() => { items = items.filter((x) => x.id !== t.id); emit(); }, ms);
}
toast.success = (text: string) => toast(text, 'success');
toast.error = (text: string) => toast(text, 'error', 6000);

export function Toaster() {
  const [list, setList] = useState<Toast[]>(items);
  useEffect(() => { listeners.add(setList); return () => { listeners.delete(setList); }; }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={cn('animate-in fade-in-0 slide-in-from-bottom-4 bg-popover text-popover-foreground flex w-full max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg')}>
          {t.kind === 'success' ? <CheckCircle2Icon className="text-success mt-0.5 size-4 shrink-0" />
            : t.kind === 'error' ? <TriangleAlertIcon className="text-destructive mt-0.5 size-4 shrink-0" />
              : <InfoIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
