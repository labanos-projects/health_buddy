/**
 * Which daily step totals from Apple Health to store. Pure, so it's easy to test.
 *
 * Totals imported from Garmin stay as they are, so long-term trends keep comparing like with like. Apple Health fills
 * the days Garmin has nothing for. The last Garmin day is often only part of a day (the export was made that
 * morning), so there the higher total wins.
 */
export interface StepDay { date: string; steps: number }
export interface StoredSteps { date: string; value: number; source: string; origin: string | null }

/** Marks a day where Apple Health took over from an unfinished Garmin day, so the day before isn't taken for the last one. */
export const COMPLETES = 'completes import';

export function stepsToStore(fromApple: StepDay[], stored: StoredSteps[]): (StepDay & { origin: string | null })[] {
  const isApple = (r: StoredSteps) => r.source === 'apple_health';
  const byDate = new Map(stored.map((r) => [r.date, r]));
  const lastImported = stored.filter((r) => !isApple(r) || r.origin === COMPLETES).map((r) => r.date).sort().pop();
  return fromApple.flatMap(({ date, steps }) => {
    if (steps <= 0) return [];
    const have = byDate.get(date);
    if (!have) return [{ date, steps, origin: null }];
    if (isApple(have)) return [{ date, steps, origin: have.origin }];
    return have.source !== 'manual' && date === lastImported && steps > have.value ? [{ date, steps, origin: COMPLETES }] : [];
  });
}
