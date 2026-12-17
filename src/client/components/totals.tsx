// The totals tiles: what was fed, pumped, slept and changed over a day, week or month.
import type { Totals } from '../../shared/care';
import { Stat } from '@/components/kit';
import { digits, useT } from '@/i18n';
import type { Tile } from '@/lib/home';
import { totalTiles } from '@/lib/total-tiles';

/**
 * For a week or month, pass `days` (how many days an average is taken over) and `avgOf`
 * (the totals of those days): each main tile then shows its daily average.
 */
export function TotalTiles({ totals, hidden = [], avgOf, days }: { totals: Totals; hidden?: Tile[]; avgOf?: Totals; days?: number }) {
  const t = useT();
  const shown = totalTiles(totals, t, (x) => digits(x), { hidden, avgOf, days });
  if (!shown.length) return <p className="bg-card text-muted-foreground shadow-soft rounded-2xl border p-4 text-center text-sm">{t.hub.totals.allHidden}</p>;

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {shown.map((x) => <Stat key={x.key} tone={x.key} label={x.label} value={x.value} sub={x.sub} />)}
    </div>
  );
}
