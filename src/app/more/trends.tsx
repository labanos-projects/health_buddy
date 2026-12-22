import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BarChart, type Bar } from '../../ui/BarChart';
import {
  formatValue, labelFor, series, summary, unit, type Metric, type Point, type Range, type Summary,
} from '../../trends/series';
import { colors, s } from '../../ui/theme';

const METRICS: { key: Metric; label: string }[] = [
  { key: 'sleep', label: 'Sleep' },
  { key: 'steps', label: 'Steps' },
];
const RANGES: { key: Range; label: string }[] = [
  { key: 'days', label: '30 days' },
  { key: 'months', label: '12 months' },
  { key: 'years', label: 'All years' },
];

function Chips<T extends string>({ items, value, onChange }: {
  items: { key: T; label: string }[]; value: T; onChange: (k: T) => void;
}) {
  return (
    <View style={s.row}>
      {items.map((it) => (
        <Pressable key={it.key} onPress={() => onChange(it.key)} style={[s.chip, value === it.key && s.chipActive]}>
          <Text style={[s.text, value === it.key && { color: '#fff' }]}>{it.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={[s.card, { flex: 1, gap: 2, padding: 12 }]}>
      <Text style={s.muted}>{label}</Text>
      <Text style={{ fontSize: 22, fontWeight: '600', color: colors.text }}>{value}</Text>
      {sub ? <Text style={s.muted}>{sub}</Text> : null}
    </View>
  );
}

/** One plain sentence comparing now with the person's own history. */
function insight(metric: Metric, sm: Summary): string | null {
  if (sm.last30 == null || sm.allTime == null) return null;
  const diff = sm.last30 - sm.allTime;
  const pct = Math.round((diff / sm.allTime) * 100);
  if (metric === 'sleep') {
    const mins = Math.round(Math.abs(diff));
    if (mins < 5) return `Your last 30 nights are right on your long-term average of ${formatValue('sleep', sm.allTime)}.`;
    return `Your last 30 nights average ${formatValue('sleep', sm.last30)}, ${mins} min ${diff > 0 ? 'more' : 'less'} than your long-term average.`;
  }
  if (Math.abs(pct) < 5) return `Your last 30 days are right on your long-term average of ${formatValue('steps', sm.allTime)} steps.`;
  return `Your last 30 days average ${formatValue('steps', sm.last30)} steps, ${Math.abs(pct)}% ${diff > 0 ? 'above' : 'below'} your long-term average.`;
}

export default function TrendsScreen() {
  const db = useSQLiteContext();
  const [metric, setMetric] = useState<Metric>('sleep');
  const [range, setRange] = useState<Range>('months');
  const [points, setPoints] = useState<Point[]>([]);
  const [sm, setSm] = useState<Summary | null>(null);
  const [showTable, setShowTable] = useState(false);

  const load = useCallback(async () => {
    setPoints(await series(db, metric, range));
    setSm(await summary(db, metric));
  }, [db, metric, range]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const fmt = (v: number) => formatValue(metric, v);
  const bars: Bar[] = points.map((p) => ({
    key: p.key,
    value: p.value,
    label: labelFor(p.key, range),
    title: `${labelFor(p.key, range, true)}${range !== 'days' ? ` · avg of ${p.n} ${metric === 'sleep' ? 'nights' : 'days'}` : ''}`,
  }));
  const labelEvery = range === 'days' ? 5 : range === 'years' ? Math.max(1, Math.ceil(bars.length / 7)) : 2;

  const yoy = sm?.last30 != null && sm.last30LastYear != null ? sm.last30 - sm.last30LastYear : null;
  const yoyText = yoy == null ? undefined
    : metric === 'sleep'
      ? `${yoy >= 0 ? '▲' : '▼'} ${Math.round(Math.abs(yoy))} min vs last year`
      : `${yoy >= 0 ? '▲' : '▼'} ${formatValue('steps', Math.abs(yoy))} vs last year`;
  const text = sm ? insight(metric, sm) : null;
  const empty = sm != null && sm.allTime == null;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Chips items={METRICS} value={metric} onChange={setMetric} />

      {empty ? (
        <View style={s.card}>
          <Text style={s.text}>
            No {metric === 'sleep' ? 'sleep' : 'step'} data yet. Connect Apple Health or import your Garmin history under
            More.
          </Text>
        </View>
      ) : (
        <>
          <View style={[s.row, { alignItems: 'stretch' }]}>
            <Tile label="Last 7 days" value={formatValue(metric, sm?.last7)} sub={unit(metric)} />
            <Tile label="Last 30 days" value={formatValue(metric, sm?.last30)} sub={yoyText} />
            <Tile label="Best year" value={formatValue(metric, sm?.bestYear?.value)} sub={sm?.bestYear?.year} />
          </View>

          {text && (
            <View style={s.card}>
              <Text style={s.text}>{text}</Text>
            </View>
          )}

          <View style={s.card}>
            <Text style={s.h2}>{metric === 'sleep' ? 'Hours asleep per night' : 'Steps per day'}</Text>
            <Chips items={RANGES} value={range} onChange={setRange} />
            {bars.length ? (
              <BarChart
                key={`${metric}-${range}`}
                bars={bars}
                format={fmt}
                labelEvery={labelEvery}
                reference={sm?.allTime != null ? { value: sm.allTime, label: 'Your avg' } : undefined}
              />
            ) : (
              <Text style={s.muted}>No data in this period.</Text>
            )}
            {bars.length > 0 && (
              <Pressable onPress={() => setShowTable(!showTable)}>
                <Text style={[s.muted, { color: colors.accent }]}>{showTable ? 'Hide numbers' : 'Show as numbers'}</Text>
              </Pressable>
            )}
            {showTable &&
              [...bars].reverse().map((b) => (
                <View key={b.key} style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={s.text}>{b.title}</Text>
                  <Text style={[s.text, { fontVariant: ['tabular-nums'] }]}>{fmt(b.value)}</Text>
                </View>
              ))}
          </View>

          {sm?.firstDate && <Text style={s.muted}>Data since {sm.firstDate}. Averages count only days with data.</Text>}
        </>
      )}
    </ScrollView>
  );
}
