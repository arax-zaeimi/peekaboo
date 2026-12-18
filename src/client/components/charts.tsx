// Small SVG charts: a column chart for the last days, the WHO growth chart and a pet's weight over time.
// Thin marks, recessive axes, hover and keyboard tooltips, and a table for screen readers.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { bandPath, columnLayout, columnPath, growthScale, linePath, timePath, timeScale, type Column, type Curve, type GrowthPoint, type TimePoint } from '@/lib/chart-math';
import { cn } from '@/lib/utils';

export type { Column, Curve, GrowthPoint };

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 70), width - 70);
  return (
    <div
      role="tooltip"
      className="bg-popover text-popover-foreground pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shadow-lg"
      style={{ left, top: y - 8 }}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
/**
 * Columns for the last few days. One series, so no legend: the title says what it is.
 * `band` shades a typical range (for example hours of sleep for the baby's age).
 */
export function ColumnChart({ data, color, band, format, title, height = 160 }: {
  data: Column[]; color: string; band?: { min: number; max: number }; format: (v: number) => string; title: string; height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const { ticks, axisW, top, plotH, slot, barW, y, cx, every } = columnLayout(data, width, height, band);
  const bottom = height - top - plotH;
  const last = data.length - 1;

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={title} className="block overflow-visible">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={axisW} x2={width} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
              <text x={axisW - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground tnum text-[10px]">{format(v)}</text>
            </g>
          ))}
          {band && (
            <rect x={axisW} width={width - axisW} y={y(band.max)} height={Math.max(0, y(band.min) - y(band.max))} className={cn(color, 'opacity-[0.10]')} />
          )}
          {data.map((d, i) => {
            const path = columnPath(cx(i) - barW / 2, barW, y(0), y(d.value));
            return (
              <g key={d.key}>
                {path && <path d={path} className={cn(color, hover !== null && hover !== i && 'opacity-50', 'transition-opacity')} />}
                {/* A hit target as wide as the day, easier than the thin column. */}
                <rect
                  x={axisW + slot * i} y={top} width={slot} height={plotH + bottom} fill="transparent" tabIndex={0} aria-label={d.tip}
                  onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} className="outline-none"
                />
                {(last - i) % every === 0 && <text x={cx(i)} y={height - 6} textAnchor="middle" className={cn('text-[11px]', i === last ? 'fill-foreground font-bold' : 'fill-muted-foreground')}>{d.label}</text>}
              </g>
            );
          })}
          {data[last] && data[last]!.value > 0 && hover === null && (
            <text x={cx(last)} y={y(data[last]!.value) - 6} textAnchor="middle" className="fill-foreground tnum text-[11px] font-bold">{format(data[last]!.value)}</text>
          )}
        </svg>
      )}
      {hover !== null && data[hover] && <Tip x={cx(hover)} y={y(data[hover]!.value)} width={width}>{data[hover]!.tip}</Tip>}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>{data.map((d) => <tr key={d.key}><th scope="row">{d.label}</th><td>{d.tip}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
/**
 * The baby's measurements over WHO percentile bands. The bands are one hue as a pale wash
 * (3rd–97th lighter, 15th–85th a step stronger) with the median as a hairline; the baby's
 * own line is the only loud thing.
 */
export function GrowthChart({ curves, points, unit, maxMonths, title, ageLabel, height = 280 }: {
  curves: Curve[]; points: GrowthPoint[]; unit: string; maxMonths: number; title: string; ageLabel: (m: number) => string; height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const sc = growthScale(curves, points, maxMonths, width, height);
  const { left, top, plotW, x, y, yTicks, xTicks } = sc;
  const line = (pts: { months: number; value: number }[]) => linePath(pts, sc);
  const band = (a: Curve, b: Curve) => bandPath(a, b, sc);
  const byP = new Map(curves.map((c) => [c.p, c]));
  const c3 = byP.get(3), c15 = byP.get(15), c50 = byP.get(50), c85 = byP.get(85), c97 = byP.get(97);

  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={title} className="block overflow-visible">
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
              <text x={left - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground tnum text-[10px]">{v}</text>
            </g>
          ))}
          {xTicks.map((m) => (
            <text key={m} x={x(m)} y={height - 8} textAnchor="middle" className="fill-muted-foreground tnum text-[10px]">{m}</text>
          ))}
          {c3 && c97 && <path d={band(c3, c97)} className="fill-growth opacity-[0.09]" />}
          {c15 && c85 && <path d={band(c15, c85)} className="fill-growth opacity-[0.12]" />}
          {c50 && <path d={line(c50.points)} fill="none" className="stroke-growth opacity-60" strokeWidth={1} />}
          {curves.map((c) => {
            const end = c.points[c.points.length - 1]!;
            return <text key={c.p} x={x(end.months) + 4} y={y(end.value)} dy="0.32em" className="fill-muted-foreground tnum text-[10px]">{c.p}</text>;
          })}
          {points.length > 1 && <path d={line(points)} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={x(p.months)} cy={y(p.value)} r={hover === i ? 6 : 4.5} className="fill-primary stroke-card" strokeWidth={2} />
              <circle
                cx={x(p.months)} cy={y(p.value)} r={14} fill="transparent" tabIndex={0} aria-label={p.tip} className="outline-none"
                onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              />
            </g>
          ))}
          <text x={left} y={top - 2} className="fill-muted-foreground text-[10px]">{unit}</text>
        </svg>
      )}
      {hover !== null && points[hover] && <Tip x={x(points[hover]!.months)} y={y(points[hover]!.value)} width={width}>{points[hover]!.tip}</Tip>}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>{points.map((p, i) => <tr key={i}><th scope="row">{ageLabel(p.months)}</th><td>{p.tip}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
/** A pet's weight over time: one line and its weigh-ins, with the date axis ending today. */
export function WeightChart({ points, unit, title, dateLabel, now, height = 220 }: {
  points: TimePoint[]; unit: string; title: string; dateLabel: (at: number) => string; now: number; height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const sc = timeScale(points, now, width, height);
  const { left, top, plotW, x, y, yTicks, xTicks } = sc;
  return (
    <div ref={ref} className="relative w-full" onPointerLeave={() => setHover(null)}>
      {width > 0 && points.length > 0 && (
        <svg width={width} height={height} role="img" aria-label={title} className="block overflow-visible">
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
              <text x={left - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground tnum text-[10px]">{v}</text>
            </g>
          ))}
          {xTicks.map((at, i) => (
            <text key={i} x={x(at)} y={height - 8} textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'} className="fill-muted-foreground tnum text-[10px]">{dateLabel(at)}</text>
          ))}
          {points.length > 1 && <path d={timePath(points, sc)} fill="none" className="stroke-growth" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={x(p.at)} cy={y(p.value)} r={hover === i ? 6 : 4.5} className="fill-growth stroke-card" strokeWidth={2} />
              <circle cx={x(p.at)} cy={y(p.value)} r={14} fill="transparent" tabIndex={0} aria-label={p.tip} className="outline-none"
                onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
            </g>
          ))}
          <text x={left} y={top - 2} className="fill-muted-foreground text-[10px]">{unit}</text>
        </svg>
      )}
      {hover !== null && points[hover] && <Tip x={x(points[hover]!.at)} y={y(points[hover]!.value)} width={width}>{points[hover]!.tip}</Tip>}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>{points.map((p, i) => <tr key={i}><th scope="row">{dateLabel(p.at)}</th><td>{p.tip}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
