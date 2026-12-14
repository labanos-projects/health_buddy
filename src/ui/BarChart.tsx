/**
 * Single-series column chart (react-native-svg).
 * Specs: columns <= 24px with a 4px rounded top, square at the baseline; 2px surface gap between touching
 * columns; hairline solid gridlines; a dashed reference line in the secondary text color with its name and
 * number; values on tap (selected column is labelled above the chart, others dim slightly).
 */
import { useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';

export const CHART = {
  mark: '#1E8A57', // validated: chroma + contrast pass on white
  grid: '#E7E7E7',
  text: '#1C2321',
  muted: '#6B7570',
};

export interface Bar {
  key: string;
  value: number;
  label: string; // axis label (short)
  title: string; // shown when selected (long)
}

interface Props {
  bars: Bar[];
  format: (v: number) => string;
  reference?: { value: number; label: string };
  height?: number;
  /** Show every nth axis label so they don't collide */
  labelEvery?: number;
}

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
};

/** Column path: square bottom, rounded top corners (r <= 4). */
function column(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

export function BarChart({ bars, format, reference, height = 180, labelEvery = 1 }: Props) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const left = 44; // y-axis labels
  const top = 8;
  const bottom = 20; // x-axis labels
  const plotW = Math.max(0, width - left);
  const plotH = height - top - bottom;

  const maxV = niceMax(Math.max(...bars.map((b) => b.value), reference?.value ?? 0) * 1.05);
  const y = (v: number) => top + plotH - (v / maxV) * plotH;
  const ticks = [0, maxV / 2, maxV];

  const slot = bars.length ? plotW / bars.length : 0;
  const barW = Math.max(2, Math.min(24, slot - 2)); // 2px surface gap when columns touch
  const sel = selected != null && selected < bars.length ? bars[selected] : null;

  return (
    <View>
      <Text style={{ fontSize: 13, color: CHART.muted, minHeight: 18 }}>
        {sel ? (
          <Text>
            <Text style={{ color: CHART.text, fontWeight: '600' }}>{format(sel.value)}</Text>  {sel.title}
          </Text>
        ) : (
          'Tap a column for its value'
        )}
      </Text>
      <View onLayout={onLayout} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {ticks.map((t) => (
              <Line key={t} x1={left} x2={width} y1={y(t)} y2={y(t)} stroke={CHART.grid} strokeWidth={1} />
            ))}
            {ticks.map((t) => (
              <SvgText key={`l${t}`} x={left - 6} y={y(t) + 4} fontSize={10} fill={CHART.muted} textAnchor="end">
                {format(t)}
              </SvgText>
            ))}
            {bars.map((b, i) => {
              const h = Math.max(1, y(0) - y(b.value));
              const x = left + i * slot + (slot - barW) / 2;
              return (
                <Path
                  key={b.key}
                  d={column(x, y(0) - h, barW, h)}
                  fill={CHART.mark}
                  opacity={selected == null || selected === i ? 1 : 0.45}
                />
              );
            })}
            {reference && (
              <>
                <Line x1={left} x2={width} y1={y(reference.value)} y2={y(reference.value)}
                  stroke={CHART.muted} strokeWidth={1.5} strokeDasharray="6,4" />
                <SvgText x={width - 2} y={y(reference.value) - 4} fontSize={10} fill={CHART.muted} textAnchor="end">
                  {`${reference.label} ${format(reference.value)}`}
                </SvgText>
              </>
            )}
            {bars.map((b, i) =>
              i % labelEvery === 0 || i === bars.length - 1 ? (
                <SvgText key={`x${b.key}`} x={left + i * slot + slot / 2} y={height - 5} fontSize={10}
                  fill={CHART.muted} textAnchor="middle">
                  {b.label}
                </SvgText>
              ) : null,
            )}
            {/* Hit targets: the full column slot, taller than the mark */}
            {bars.map((b, i) => (
              <Rect key={`h${b.key}`} x={left + i * slot} y={top} width={slot} height={plotH + bottom}
                fill="transparent" onPress={() => setSelected(selected === i ? null : i)} />
            ))}
          </Svg>
        )}
      </View>
      {sel && (
        <Pressable onPress={() => setSelected(null)}>
          <Text style={{ fontSize: 12, color: CHART.muted }}>Tap again to clear</Text>
        </Pressable>
      )}
    </View>
  );
}
