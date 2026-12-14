import { View } from 'react-native';
import { CHART } from './../ui/BarChart';

/** Progress meter: fill in the series green, track a lighter step of the same green. */
export function Meter({ fraction, height = 8 }: { fraction: number; height?: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: '#D3E8DC', overflow: 'hidden' }}
      accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
      <View style={{ width: `${pct}%`, height, borderRadius: height / 2, backgroundColor: CHART.mark }} />
    </View>
  );
}
