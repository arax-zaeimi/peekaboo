import { useEffect, useState } from 'react';
import { Slider } from '@/components/ui/slider';
import { useT } from '@/i18n';
import { clampLight, DEFAULT_LIGHT } from '@/lib/light';
import { prefs } from '@/lib/prefs';
import { cn } from '@/lib/utils';

/** The level a parent turns the light on at: the last one they chose. */
export function savedLight(): number {
  return clampLight(prefs.get('lightLevel', DEFAULT_LIGHT)) || DEFAULT_LIGHT;
}

/**
 * The night light's brightness, set from the watching phone. `level` is what the baby's phone
 * reports; while a finger is on the slider, the slider shows the finger's value instead.
 */
export function LightControl({ level, send, className, onDark }: {
  level: number; send: (level: number) => void; className?: string; onDark?: boolean;
}) {
  const t = useT();
  const [draft, setDraft] = useState<number | null>(null);
  // The baby's phone caught up: show its value again.
  useEffect(() => { if (draft != null && draft === level) setDraft(null); }, [level, draft]);
  const shown = draft ?? level;
  return (
    <div className={cn('grid gap-1', className)}>
      <div className="flex items-center justify-between gap-2 text-sm font-bold">
        <span>{t.watch.light.title}</span>
        <span className={onDark ? 'text-white/70' : 'text-muted-foreground'}>{t.watch.light.percent(shown)}</span>
      </div>
      <Slider
        min={1} max={100} step={1} value={[Math.max(1, shown)]} aria-label={t.watch.light.aria}
        onValueChange={(v) => { const x = clampLight(v[0]); setDraft(x); send(x); }}
        onValueCommit={(v) => { const x = clampLight(v[0]); prefs.set('lightLevel', x); }}
      />
      {/* Over the full-screen car picture the hint would cover the baby: the Monitor page shows it. */}
      {!onDark && <p className="text-muted-foreground text-xs">{t.watch.light.hint}</p>}
    </div>
  );
}
