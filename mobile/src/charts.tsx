// The charts for the phone: a column chart across days, the WHO growth chart and a pet's weight over time. The numbers
// come from ../../src/client/lib/chart-math (the web app draws the same ones); this file only draws.
// There is no hover on a phone, so tapping a column or a point shows its value under the chart.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { bandPath, columnLayout, columnPath, growthScale, linePath, timePath, timeScale, type Column, type Curve, type GrowthPoint, type TimePoint } from '../../src/client/lib/chart-math';
import { colors } from './ui';

const AXIS = '#9a99a8';

/** A pale shade of a colour, for bands (a hex colour plus an alpha). */
const wash = (hex: string, alpha: number) => `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;

function useWidth() {
  const [width, setWidth] = useState(0);
  return [width, { onLayout: (e: { nativeEvent: { layout: { width: number } } }) => setWidth(Math.round(e.nativeEvent.layout.width)) }] as const;
}

/**
 * Columns for the last few days. One series, so no legend: the title says what it is.
 * `band` shades a typical range (for example hours of sleep for the baby's age).
 */
export function ColumnChart({ data, color, band, format, title, height = 160 }: {
  data: Column[]; color: string; band?: { min: number; max: number }; format: (v: number) => string; title: string; height?: number;
}) {
  const [width, size] = useWidth();
  const [pick, setPick] = useState<number | null>(null);
  const { ticks, axisW, top, plotH, slot, barW, y, cx, every } = columnLayout(data, width, height, band);
  const bottom = height - top - plotH;
  const last = data.length - 1;
  const shown = pick ?? last;

  return (
    <View {...size} accessibilityLabel={title}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {ticks.map((v) => (
            <G key={v}>
              <Line x1={axisW} x2={width} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={axisW - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill={AXIS}>{format(v)}</SvgText>
            </G>
          ))}
          {band ? <Rect x={axisW} width={width - axisW} y={y(band.max)} height={Math.max(0, y(band.min) - y(band.max))} fill={wash(color, 0.12)} /> : null}
          {data.map((d, i) => {
            const path = columnPath(cx(i) - barW / 2, barW, y(0), y(d.value));
            return (
              <G key={d.key}>
                {path ? <Path d={path} fill={color} opacity={pick !== null && pick !== i ? 0.45 : 1} /> : null}
                {/* A hit target as wide as the day, easier than the thin column. */}
                <Rect x={axisW + slot * i} y={top} width={slot} height={plotH + bottom} fill="transparent" onPress={() => setPick(pick === i ? null : i)} />
                {(last - i) % every === 0 ? (
                  <SvgText x={cx(i)} y={height - 6} textAnchor="middle" fontSize={11} fontWeight={i === last ? '700' : '400'} fill={i === last ? colors.text : AXIS}>{d.label}</SvgText>
                ) : null}
              </G>
            );
          })}
        </Svg>
      ) : null}
      {data[shown] ? <Text style={styles.tip}>{data[shown]!.tip}</Text> : null}
    </View>
  );
}

/**
 * The baby's measurements over WHO percentile bands. The bands are one hue as a pale wash
 * (3rd–97th lighter, 15th–85th a step stronger) with the median as a hairline; the baby's
 * own line is the only loud thing.
 */
export function GrowthChart({ curves, points, unit, maxMonths, title, color, height = 280 }: {
  curves: Curve[]; points: GrowthPoint[]; unit: string; maxMonths: number; title: string; color: string; height?: number;
}) {
  const [width, size] = useWidth();
  const [pick, setPick] = useState<number | null>(null);
  const sc = growthScale(curves, points, maxMonths, width, height);
  const { left, top, plotW, x, y, yTicks, xTicks } = sc;
  const byP = new Map(curves.map((c) => [c.p, c]));
  const c3 = byP.get(3), c15 = byP.get(15), c50 = byP.get(50), c85 = byP.get(85), c97 = byP.get(97);
  const shown = pick ?? points.length - 1;

  return (
    <View {...size} accessibilityLabel={title}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {yTicks.map((v) => (
            <G key={v}>
              <Line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={left - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill={AXIS}>{v}</SvgText>
            </G>
          ))}
          {xTicks.map((m) => <SvgText key={m} x={x(m)} y={height - 8} textAnchor="middle" fontSize={10} fill={AXIS}>{m}</SvgText>)}
          {c3 && c97 ? <Path d={bandPath(c3, c97, sc)} fill={wash(color, 0.14)} /> : null}
          {c15 && c85 ? <Path d={bandPath(c15, c85, sc)} fill={wash(color, 0.2)} /> : null}
          {c50 ? <Path d={linePath(c50.points, sc)} fill="none" stroke={color} strokeOpacity={0.6} strokeWidth={1} /> : null}
          {curves.map((c) => {
            const end = c.points[c.points.length - 1]!;
            return <SvgText key={c.p} x={x(end.months) + 4} y={y(end.value) + 4} fontSize={10} fill={AXIS}>{c.p}</SvgText>;
          })}
          {points.length > 1 ? <Path d={linePath(points, sc)} fill="none" stroke={colors.primary} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {points.map((p, i) => (
            <G key={i}>
              <Circle cx={x(p.months)} cy={y(p.value)} r={shown === i ? 6 : 4.5} fill={colors.primary} stroke={colors.card} strokeWidth={2} />
              <Circle cx={x(p.months)} cy={y(p.value)} r={18} fill="transparent" onPress={() => setPick(pick === i ? null : i)} />
            </G>
          ))}
          <SvgText x={left} y={top - 2} fontSize={10} fill={AXIS}>{unit}</SvgText>
        </Svg>
      ) : null}
      {points[shown] ? <Text style={styles.tip}>{points[shown]!.tip}</Text> : null}
    </View>
  );
}

/** A pet's weight over time: one line and its weigh-ins, with the date axis ending today. */
export function WeightChart({ points, unit, title, dateLabel, now, color, height = 240 }: {
  points: TimePoint[]; unit: string; title: string; dateLabel: (at: number) => string; now: number; color: string; height?: number;
}) {
  const [width, size] = useWidth();
  const [pick, setPick] = useState<number | null>(null);
  const sc = timeScale(points, now, width, height);
  const { left, top, plotW, x, y, yTicks, xTicks } = sc;
  const shown = pick ?? points.length - 1;

  return (
    <View {...size} accessibilityLabel={title}>
      {width > 0 && points.length > 0 ? (
        <Svg width={width} height={height}>
          {yTicks.map((v) => (
            <G key={v}>
              <Line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={left - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill={AXIS}>{v}</SvgText>
            </G>
          ))}
          {xTicks.map((at, i) => (
            <SvgText key={i} x={x(at)} y={height - 8} textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'} fontSize={10} fill={AXIS}>{dateLabel(at)}</SvgText>
          ))}
          {points.length > 1 ? <Path d={timePath(points, sc)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {points.map((p, i) => (
            <G key={i}>
              <Circle cx={x(p.at)} cy={y(p.value)} r={shown === i ? 6 : 4.5} fill={color} stroke={colors.card} strokeWidth={2} />
              <Circle cx={x(p.at)} cy={y(p.value)} r={18} fill="transparent" onPress={() => setPick(pick === i ? null : i)} />
            </G>
          ))}
          <SvgText x={left} y={top - 2} fontSize={10} fill={AXIS}>{unit}</SvgText>
        </Svg>
      ) : null}
      {points[shown] ? <Text style={styles.tip}>{points[shown]!.tip}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { marginTop: 8, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.text },
});
