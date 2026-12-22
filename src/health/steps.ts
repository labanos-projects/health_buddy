/**
 * Which daily step totals from Apple Health to store. Pure, so it's easy to test.
 *
 * Totals imported from Garmin stay as they are, so long-term trends keep comparing like with like. Apple Health fills
 * the days Garmin has nothing for. The last Garmin day is often only part of a day (the export was made that
 * morning), so there the higher total wins.
 */
export interface StepDay { date: string; steps: number }
export interface StoredSteps { date: string; value: number; source: string }

export function stepsToStore(fromApple: StepDay[], stored: StoredSteps[]): StepDay[] {
  const others = new Map(stored.filter((r) => r.source !== 'apple_health').map((r) => [r.date, r]));
  const lastOther = [...others.keys()].sort().pop();
  return fromApple.filter(({ date, steps }) => {
    if (steps <= 0) return false;
    const other = others.get(date);
    if (!other) return true;
    return other.source !== 'manual' && date === lastOther && steps > other.value;
  });
}
