// Two small SVG charts: a 7-day column chart and the WHO growth chart.
// Thin marks, recessive axes, hover and keyboard tooltips, and a table for screen readers.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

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

/** Clean axis ticks: 0 and a few round steps up to the top. */
function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
  if (out[out.length - 1]! < max) out.push(Math.round((out[out.length - 1]! + step) * 1000) / 1000);
  return out;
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
export interface Column { key: string; label: string; value: number; tip: string }

/**
 * Columns for the last few days. One series, so no legend: the title says what it is.
 * `band` shades a typical range (for example hours of sleep for the baby's age).
 */
export function ColumnChart({ data, color, band, format, title, height = 160 }: {
  data: Column[]; color: string; band?: { min: number; max: number }; format: (v: number) => string; title: string; height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const axisW = 30, bottom = 22, top = 18;
  const plotH = height - bottom - top;
  const max = Math.max(...data.map((d) => d.value), band?.max ?? 0, 1);
  const ticks = niceTicks(max);
  const yMax = ticks[ticks.length - 1]!;
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const slot = width > axisW ? (width - axisW) / data.length : 0;
  const barW = Math.min(24, slot * 0.55);
  const cx = (i: number) => axisW + slot * i + slot / 2;
  const last = data.length - 1;
  // A month has too many columns to name them all: name every second or third, ending with the last.
  const every = slot ? Math.max(1, Math.ceil(18 / slot)) : 1;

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
            const h = Math.max(0, y(0) - y(d.value));
            const r = Math.min(4, h / 2, barW / 2);
            const x0 = cx(i) - barW / 2, y0 = y(d.value);
            // 4px rounded top, square at the baseline.
            const path = h <= 0 ? '' : `M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + barW - r} Q${x0 + barW},${y0} ${x0 + barW},${y0 + r} V${y(0)} Z`;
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
export interface GrowthPoint { months: number; value: number; tip: string }
export interface Curve { p: number; points: { months: number; value: number }[] }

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
  const left = 36, right = 34, top = 12, bottom = 26;
  const all = [...curves.flatMap((c) => c.points.map((p) => p.value)), ...points.map((p) => p.value)];
  const lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.06;
  const yMin = Math.max(0, Math.floor(lo - pad)), yMax = Math.ceil(hi + pad);
  const plotW = Math.max(0, width - left - right), plotH = height - top - bottom;
  const x = (m: number) => left + (m / maxMonths) * plotW;
  const y = (v: number) => top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  const step = (yMax - yMin) > 40 ? 10 : (yMax - yMin) > 16 ? 5 : (yMax - yMin) > 8 ? 2 : 1;
  const yTicks: number[] = [];
  for (let v = Math.ceil(yMin / step) * step; v <= yMax; v += step) yTicks.push(v);
  const xStep = maxMonths > 12 ? 3 : maxMonths > 6 ? 2 : 1;
  const xTicks: number[] = [];
  for (let m = 0; m <= maxMonths; m += xStep) xTicks.push(m);

  const line = (pts: { months: number; value: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.months).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const band = (a: Curve, b: Curve) => `${line(a.points)} ${b.points.slice().reverse().map((p) => `L${x(p.months).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} Z`;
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
