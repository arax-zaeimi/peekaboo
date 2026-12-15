// "Customize home": which sections to show, in which order, and which totals.
import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useT } from '@/i18n';
import { DEFAULT_LAYOUT, moveGadget, TILES, type Gadget, type HomeLayout, type Tile } from '@/lib/home';
import { cn } from '@/lib/utils';

const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

export function Customize({ open, onOpenChange, layout, onChange }: {
  open: boolean; onOpenChange: (o: boolean) => void; layout: HomeLayout; onChange: (l: HomeLayout) => void;
}) {
  const t = useT();
  const H = t.hub.home;
  const tileName: Record<Tile, string> = {
    feed: t.hub.today.feeds, pump: t.hub.totals.pumped, sleep: t.hub.today.sleep, diaper: t.hub.today.diapers,
    med: t.hub.types.med!, temp: t.hub.types.temp!, growth: t.hub.totals.measurements, note: t.hub.totals.notes,
  };
  const move = (g: Gadget, step: -1 | 1) => onChange({ ...layout, order: moveGadget(layout.order, g, step) });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{H.title}</DialogTitle>
          <DialogDescription>{H.sub}</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {layout.order.map((g, i) => {
            const on = !layout.hidden.includes(g);
            return (
              <li key={g} className="bg-card grid gap-3 rounded-2xl border p-3">
                <div className="flex items-center gap-2">
                  <Switch id={`home-${g}`} checked={on} onCheckedChange={() => onChange({ ...layout, hidden: toggle(layout.hidden, g) })} />
                  <label htmlFor={`home-${g}`} className={cn('min-w-0 flex-1 font-semibold', !on && 'text-muted-foreground')}>{H.gadgets[g]}</label>
                  <Button size="icon" variant="ghost" aria-label={H.up(H.gadgets[g])} disabled={i === 0} onClick={() => move(g, -1)}><ArrowUpIcon /></Button>
                  <Button size="icon" variant="ghost" aria-label={H.down(H.gadgets[g])} disabled={i === layout.order.length - 1} onClick={() => move(g, 1)}><ArrowDownIcon /></Button>
                </div>
                {g === 'totals' && on && (
                  <div role="group" aria-label={H.gadgets.totals} className="flex flex-wrap gap-1.5">
                    {TILES.map((k) => {
                      const shown = !layout.hiddenTiles.includes(k);
                      return (
                        <button key={k} type="button" aria-pressed={shown} onClick={() => onChange({ ...layout, hiddenTiles: toggle(layout.hiddenTiles, k) })}
                          className={cn('focus-visible:ring-ring/50 rounded-full border px-3 py-1.5 text-sm font-semibold outline-none focus-visible:ring-[3px]', shown ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground line-through')}>
                          {tileName[k]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => onChange(DEFAULT_LAYOUT)}>{H.reset}</Button>
          <Button onClick={() => onOpenChange(false)}>{H.done}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
