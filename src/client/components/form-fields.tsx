// Draws the form fields that pet-form.ts describes: choices, tick lists, numbers, text, yes/no and dates.
import type { ReactNode } from 'react';
import { Field, Segmented } from '@/components/kit';
import { Input } from '@/components/ui/input';
import type { FieldDef, FormValues } from '@/lib/pet-form';
import { cn } from '@/lib/utils';

/** A rounded button that is on or off. Used for tick lists and yes/no. */
export function Chip({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('focus-visible:ring-ring/50 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px]',
        on ? 'border-primary bg-primary/10 text-primary' : 'bg-card text-muted-foreground hover:bg-accent', className)}>
      {children}
    </button>
  );
}

const TEXTAREA = 'border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-xl border px-3.5 py-3 text-base outline-none focus-visible:ring-[3px]';

export function FormFields({ fields, values, onChange, prefix = 'f' }: {
  fields: FieldDef[]; values: FormValues; onChange: (id: string, value: string | boolean | string[]) => void; prefix?: string;
}) {
  const text = (id: string) => String(values[id] ?? '');
  return (
    <>
      {fields.map((f) => {
        const id = `${prefix}-${f.id}`;
        switch (f.kind) {
          case 'choice':
            return (
              <Field key={f.id} label={f.label}>
                {f.options.length <= 3
                  ? <Segmented label={f.label} value={text(f.id)} onChange={(v) => onChange(f.id, v)} options={f.options} />
                  : (
                    <div role="radiogroup" aria-label={f.label} className="flex flex-wrap gap-2">
                      {f.options.map((o) => <Chip key={o.value} on={text(f.id) === o.value} onClick={() => onChange(f.id, o.value)}>{o.label}</Chip>)}
                    </div>
                  )}
              </Field>
            );
          case 'multi': {
            const on = Array.isArray(values[f.id]) ? (values[f.id] as string[]) : [];
            return (
              <Field key={f.id} label={f.label}>
                <div role="group" aria-label={f.label} className="flex flex-wrap gap-2">
                  {f.options.map((o) => (
                    <Chip key={o.value} on={on.includes(o.value)} onClick={() => onChange(f.id, on.includes(o.value) ? on.filter((x) => x !== o.value) : [...on, o.value])}>{o.label}</Chip>
                  ))}
                </div>
              </Field>
            );
          }
          case 'bool':
            return <Chip key={f.id} on={!!values[f.id]} onClick={() => onChange(f.id, !values[f.id])} className="h-14 rounded-xl text-base">{f.label}</Chip>;
          case 'number':
            return (
              <Field key={f.id} label={f.unit ? `${f.label} (${f.unit})` : f.label} htmlFor={id} help={f.help}>
                <Input id={id} inputMode="decimal" value={text(f.id)} onChange={(e) => onChange(f.id, e.target.value)} placeholder={f.placeholder} />
              </Field>
            );
          case 'text':
            return (
              <Field key={f.id} label={f.label} htmlFor={id} help={f.help}>
                {f.multiline
                  ? <textarea id={id} value={text(f.id)} onChange={(e) => onChange(f.id, e.target.value)} maxLength={f.max} rows={4} className={TEXTAREA} />
                  : <Input id={id} value={text(f.id)} onChange={(e) => onChange(f.id, e.target.value)} maxLength={f.max} placeholder={f.placeholder} />}
              </Field>
            );
          case 'date':
            return (
              <Field key={f.id} label={f.label} htmlFor={id} help={f.help}>
                <Input id={id} type="date" value={text(f.id)} onChange={(e) => onChange(f.id, e.target.value)} />
              </Field>
            );
        }
      })}
    </>
  );
}
