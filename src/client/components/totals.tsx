// The totals tiles: what was fed, pumped, slept and changed over a day, week or month.
import type { Totals } from '../../shared/care';
import { Stat } from '@/components/kit';
import { digits, useT } from '@/i18n';
import type { Tile } from '@/lib/home';

/** Tiles that show even at zero. The others appear once there is something to show. */
const ALWAYS: Tile[] = ['feed', 'pump', 'sleep', 'diaper'];

const one = (x: number) => Math.round(x * 10) / 10;

/**
 * For a week or month, pass `days` (how many days an average is taken over) and `avgOf`
 * (the totals of those days): each main tile then shows its daily average.
 */
export function TotalTiles({ totals: s, hidden = [], avgOf, days }: { totals: Totals; hidden?: Tile[]; avgOf?: Totals; days?: number }) {
  const t = useT();
  const L = t.hub.totals;
  const join = (parts: (string | false)[]) => digits(parts.filter(Boolean).join(' · ')) || undefined;
  const avg = (pick: (x: Totals) => number, text: (v: number) => string) => (avgOf && days ? L.aDay(text(pick(avgOf) / days)) : undefined);
  const count = (v: number) => digits(one(v));
  const ml = (v: number) => digits(L.ml(Math.round(v)));
  const dur = (v: number) => digits(t.hub.dur(v));

  const tiles: Record<Tile, { label: string; value: string; sub?: string; n: number }> = {
    feed: {
      label: t.hub.today.feeds, value: digits(s.feeds), n: s.feeds,
      sub: days ? avg((x) => x.feeds, count) : join([s.breastMin > 0 && L.breast(t.hub.dur(s.breastMin)), s.bottleMl > 0 && t.hub.today.bottle(s.bottleMl), s.solids > 0 && L.solids(s.solids)]),
    },
    pump: { label: L.pumped, value: ml(s.pumpMl), n: s.pumps, sub: days ? avg((x) => x.pumpMl, ml) : join([s.pumps > 0 && L.times(s.pumps)]) },
    sleep: { label: t.hub.today.sleep, value: dur(s.sleepMin), n: s.sleeps, sub: days ? avg((x) => x.sleepMin, dur) : join([s.sleeps > 0 && L.sleeps(s.sleeps)]) },
    diaper: { label: t.hub.today.diapers, value: digits(s.diapers), n: s.diapers, sub: days ? avg((x) => x.diapers, count) : digits(t.hub.today.wetDirty(s.wet, s.dirty)) },
    med: { label: t.hub.types.med!, value: digits(s.meds), n: s.meds, sub: digits(L.doses(s.meds)) },
    temp: { label: t.hub.types.temp!, sub: L.highest, value: s.maxTemp === null ? '–' : digits(t.hub.log.describe.temp(s.maxTemp)), n: s.temps },
    growth: { label: L.measurements, value: digits(s.growth), n: s.growth },
    note: { label: L.notes, value: digits(s.notes), n: s.notes },
  };
  const shown = (Object.keys(tiles) as Tile[]).filter((k) => !hidden.includes(k) && (ALWAYS.includes(k) || tiles[k].n > 0));
  if (!shown.length) return <p className="bg-card text-muted-foreground shadow-soft rounded-2xl border p-4 text-center text-sm">{L.allHidden}</p>;

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {shown.map((k) => <Stat key={k} tone={k} label={tiles[k].label} value={tiles[k].value} sub={tiles[k].sub} />)}
    </div>
  );
}
