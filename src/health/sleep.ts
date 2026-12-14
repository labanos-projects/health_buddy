/**
 * Turns Apple Health sleep-stage samples into one row per night. Pure logic (no native imports) so it can be tested.
 */
import type { SleepNight } from '../data/schema';

/** HKCategoryValueSleepAnalysis raw values */
export const SLEEP = { inBed: 0, asleepUnspecified: 1, awake: 2, asleepCore: 3, asleepDeep: 4, asleepREM: 5 } as const;

/** Samples further apart than this belong to different nights. */
const NIGHT_GAP_MS = 4 * 3600_000;

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar date YYYY-MM-DD */
export const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export type SleepSample = {
  startDate: Date;
  endDate: Date;
  value: number;
  sourceRevision?: { source?: { name?: string; bundleIdentifier?: string } };
};

type Night = Omit<SleepNight, 'id' | 'createdAt' | 'updatedAt' | 'source'>;

/**
 * - A night belongs to the local date you woke up (end of its last sample).
 * - Samples less than 4 hours apart belong to the same night.
 * - If several apps recorded the same night (e.g. Garmin and the iPhone), the source with the most
 *   asleep time wins, so nothing is counted twice.
 */
export async function buildSleepNights(
  samples: readonly SleepSample[],
  now: string,
  idFor: (date: string) => Promise<string>,
): Promise<SleepNight[]> {
  const bySource = new Map<string, SleepSample[]>();
  for (const s of samples) {
    const key = s.sourceRevision?.source?.bundleIdentifier ?? s.sourceRevision?.source?.name ?? 'unknown';
    if (!bySource.has(key)) bySource.set(key, []);
    bySource.get(key)!.push(s);
  }

  const best = new Map<string, Night>(); // date -> best night so far
  for (const list of bySource.values()) {
    const sorted = [...list].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
    let group: SleepSample[] = [];
    let groupEnd = 0;
    const flush = () => {
      if (!group.length) return;
      const night = summarise(group);
      const prev = best.get(night.date);
      if (night.asleepMin > 0 && (!prev || night.asleepMin > prev.asleepMin)) best.set(night.date, night);
      group = [];
      groupEnd = 0;
    };
    for (const s of sorted) {
      if (group.length && s.startDate.getTime() - groupEnd > NIGHT_GAP_MS) flush();
      group.push(s);
      groupEnd = Math.max(groupEnd, s.endDate.getTime());
    }
    flush();
  }

  const rows: SleepNight[] = [];
  for (const n of best.values()) {
    rows.push({ ...n, id: await idFor(n.date), createdAt: now, updatedAt: now, source: 'apple_health' });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

export function summarise(group: readonly SleepSample[]): Night {
  let asleep = 0, deep = 0, rem = 0, core = 0, awake = 0;
  let hasStages = false;
  for (const s of group) {
    const min = (s.endDate.getTime() - s.startDate.getTime()) / 60000;
    switch (s.value) {
      case SLEEP.asleepDeep: deep += min; asleep += min; hasStages = true; break;
      case SLEEP.asleepREM: rem += min; asleep += min; hasStages = true; break;
      case SLEEP.asleepCore: core += min; asleep += min; hasStages = true; break;
      case SLEEP.asleepUnspecified: asleep += min; break;
      case SLEEP.awake: awake += min; break;
      default: break; // inBed is not counted as sleep
    }
  }
  const start = group.reduce((m, s) => (s.startDate < m ? s.startDate : m), group[0].startDate);
  const end = group.reduce((m, s) => (s.endDate > m ? s.endDate : m), group[0].endDate);
  return {
    date: localDate(end),
    asleepMin: Math.round(asleep),
    deepMin: hasStages ? Math.round(deep) : null,
    remMin: hasStages ? Math.round(rem) : null,
    coreMin: hasStages ? Math.round(core) : null,
    awakeMin: Math.round(awake),
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    origin: group[0].sourceRevision?.source?.name ?? null,
  };
}
