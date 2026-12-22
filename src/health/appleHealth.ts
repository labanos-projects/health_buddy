/**
 * Apple Health import (read-only).
 *
 * Reads workouts, sleep, steps, weight, resting heart rate and VO2max from HealthKit into the on-device database.
 * Nothing leaves the phone. Garmin data arrives here via Garmin Connect → Apple Health.
 *
 * Idempotent: rows imported from Apple Health use the HealthKit sample UUID as their id (sleep nights get a
 * stable id per date), so syncing again updates rows instead of duplicating them.
 */
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { stableId } from '../data/ids';
import {
  WorkoutActivityType,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryStatisticsCollectionForQuantity,
  queryStatisticsForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';
import type { Activity, Measurement } from '../data/schema';
import { buildSleepNights, localDate } from './sleep';
import { stepsToStore, type StepDay, type StoredSteps } from './steps';
import { getMeta, setMeta, upsertImportedActivity, upsertImportedMeasurement, upsertSleep } from '../data/repo';

const LAST_SYNC_KEY = 'appleHealth.lastSync';
/** Set once steps have been read all the way back (they were added after the first syncs) */
const STEPS_READ_KEY = 'appleHealth.stepsRead';
/** How far back the first sync reaches. */
const FIRST_SYNC_DAYS = 730;
/** Later syncs re-read a few days back, so late-arriving data (e.g. a delayed Garmin sync) is caught. */
const OVERLAP_DAYS = 7;

const READ_TYPES = [
  'HKWorkoutTypeIdentifier',
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKQuantityTypeIdentifierBodyMass',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierVO2Max',
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierStepCount',
] as const;

export function appleHealthAvailable(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    return isHealthDataAvailable();
  } catch {
    return false;
  }
}

export async function getLastSync(db: SQLiteDatabase): Promise<string | null> {
  return getMeta(db, LAST_SYNC_KEY);
}

export interface SyncResult {
  workouts: number;
  sleepNights: number;
  measurements: number;
  stepDays: number;
  since: string;
}

// ---------- helpers ----------


function toMinutes(q: { quantity: number; unit: string } | undefined): number | null {
  if (!q) return null;
  switch (q.unit) {
    case 's': return q.quantity / 60;
    case 'min': return q.quantity;
    case 'hr': return q.quantity * 60;
    default: return null;
  }
}

function toKm(q: { quantity: number; unit: string } | undefined): number | null {
  if (!q || !q.quantity) return null;
  switch (q.unit) {
    case 'm': return q.quantity / 1000;
    case 'km': return q.quantity;
    case 'mi': return q.quantity * 1.609344;
    case 'yd': return q.quantity * 0.0009144;
    default: return null;
  }
}

const round1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

/** Map HealthKit workout types to the app's simple activity types. */
const WORKOUT_TYPES: Partial<Record<WorkoutActivityType, string>> = {
  [WorkoutActivityType.running]: 'running',
  [WorkoutActivityType.walking]: 'walk',
  [WorkoutActivityType.hiking]: 'hiking',
  [WorkoutActivityType.golf]: 'golf',
  [WorkoutActivityType.cycling]: 'cycling',
  [WorkoutActivityType.handCycling]: 'cycling',
  [WorkoutActivityType.soccer]: 'soccer',
  [WorkoutActivityType.handball]: 'handball',
  [WorkoutActivityType.swimming]: 'swimming',
  [WorkoutActivityType.yoga]: 'yoga',
  [WorkoutActivityType.pilates]: 'pilates',
  [WorkoutActivityType.traditionalStrengthTraining]: 'gym',
  [WorkoutActivityType.functionalStrengthTraining]: 'gym',
  [WorkoutActivityType.coreTraining]: 'gym',
  [WorkoutActivityType.highIntensityIntervalTraining]: 'gym',
  [WorkoutActivityType.crossTraining]: 'gym',
  [WorkoutActivityType.mixedCardio]: 'gym',
  [WorkoutActivityType.elliptical]: 'gym',
  [WorkoutActivityType.rowing]: 'gym',
  [WorkoutActivityType.stairs]: 'gym',
};

const originOf = (s: { sourceRevision?: { source?: { name?: string } } }) =>
  s.sourceRevision?.source?.name ?? null;

// ---------- steps ----------

/**
 * One total per day. Apple Health combines the sources (watch, iPhone) itself, so steps counted by both count once:
 * the same number as in the Health app.
 */
async function readSteps(since: Date): Promise<StepDay[]> {
  const midnight = new Date(since.getFullYear(), since.getMonth(), since.getDate());
  const days = await queryStatisticsCollectionForQuantity(
    'HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], midnight, { day: 1 },
    { unit: 'count', filter: { date: { startDate: midnight } } },
  );
  return days.flatMap((d) => (d.startDate && d.sumQuantity
    ? [{ date: localDate(d.startDate), steps: Math.round(d.sumQuantity.quantity) }] : []));
}

// ---------- sync ----------

/**
 * Asks for read access (iOS only shows the sheet the first time) and imports everything since the last sync.
 */
export async function syncAppleHealth(db: SQLiteDatabase): Promise<SyncResult> {
  if (!appleHealthAvailable()) throw new Error('Apple Health is not available on this device.');

  // Must happen before any query, otherwise HealthKit queries crash the app.
  await requestAuthorization({ toRead: READ_TYPES });

  const last = await getLastSync(db);
  const since = last
    ? new Date(new Date(last).getTime() - OVERLAP_DAYS * 86400_000)
    : new Date(Date.now() - FIRST_SYNC_DAYS * 86400_000);
  const syncStartedAt = new Date().toISOString();
  const dateFilter = { date: { startDate: since } };

  const [workouts, sleepSamples, weights, restingHr, vo2] = await Promise.all([
    queryWorkoutSamples({ limit: 0, ascending: true, filter: dateFilter }),
    queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', { limit: 0, ascending: true, filter: dateFilter }),
    queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', { limit: 0, ascending: true, unit: 'kg', filter: dateFilter }),
    queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', { limit: 0, ascending: true, unit: 'count/min', filter: dateFilter }),
    queryQuantitySamples('HKQuantityTypeIdentifierVO2Max', { limit: 0, ascending: true, unit: 'ml/(kg*min)', filter: dateFilter }),
  ]);

  // The first time all the way back, so days missed before steps were read here are filled in too.
  const stepsReadBefore = (await getMeta(db, STEPS_READ_KEY)) != null;
  let appleSteps: StepDay[] = [];
  try {
    appleSteps = await readSteps(stepsReadBefore ? since : new Date(Date.now() - FIRST_SYNC_DAYS * 86400_000));
  } catch {
    // Steps may never stop the rest of the sync; the next one tries again.
  }

  const now = new Date().toISOString();
  let measurementCount = 0;

  // Read everything first, then write in one transaction.
  const activityRows: Activity[] = workouts.map((w) => ({
    id: w.uuid,
    createdAt: now,
    updatedAt: now,
    source: 'apple_health',
    date: localDate(w.startDate),
    type: WORKOUT_TYPES[w.workoutActivityType] ?? 'other',
    durationMin: round1(toMinutes(w.duration) ?? (w.endDate.getTime() - w.startDate.getTime()) / 60000),
    distanceKm: round1(toKm(w.totalDistance)),
    note: null,
    origin: originOf(w),
    startAt: w.startDate.toISOString(),
  }));

  const measurementRows: Measurement[] = [
    ...weights.map((s) => ({ s, kind: 'weight', unit: 'kg', digits: 1 })),
    ...restingHr.map((s) => ({ s, kind: 'resting_hr', unit: 'bpm', digits: 0 })),
    ...vo2.map((s) => ({ s, kind: 'vo2max', unit: 'ml/kg/min', digits: 1 })),
  ].map(({ s, kind, unit, digits }) => ({
    id: s.uuid,
    createdAt: now,
    updatedAt: now,
    source: 'apple_health' as const,
    date: localDate(s.startDate),
    kind,
    value: Number(s.quantity.toFixed(digits)),
    unit,
    origin: originOf(s),
  }));

  // Average heart rate per workout, from whatever watch wrote heart-rate samples (Garmin, Apple Watch, …).
  for (const a of activityRows) {
    const w = workouts.find((x) => x.uuid === a.id);
    if (!w) continue;
    try {
      const st = await queryStatisticsForQuantity('HKQuantityTypeIdentifierHeartRate', ['discreteAverage'], {
        unit: 'count/min',
        filter: { date: { startDate: w.startDate, endDate: w.endDate } },
      });
      const avg = st.averageQuantity?.quantity;
      if (avg && avg > 30) a.avgHr = Math.round(avg);
    } catch {
      // no heart-rate data for this workout
    }
  }

  const storedSteps = await db.getAllAsync<StoredSteps>("SELECT date, value, source, origin FROM measurements WHERE kind = 'steps'");
  const stepRows: Measurement[] = await Promise.all(stepsToStore(appleSteps, storedSteps).map(async ({ date, steps, origin }) => ({
    id: await stableId(`apple_health:steps:${date}`), createdAt: now, updatedAt: now, source: 'apple_health' as const,
    date, kind: 'steps', value: steps, unit: 'steps', origin,
  })));

  const sleepRows = await buildSleepNights(sleepSamples, now, (date) => stableId(`apple_health:sleep:${date}`));

  await db.withTransactionAsync(async () => {
    for (const a of activityRows) await upsertImportedActivity(db, a);
    for (const m of measurementRows) { await upsertImportedMeasurement(db, m); measurementCount++; }
    for (const m of stepRows) await upsertImportedMeasurement(db, m);
    for (const n of sleepRows) await upsertSleep(db, n);
    // Nothing at all usually means steps aren't allowed yet: then look all the way back again next time.
    if (appleSteps.length) await setMeta(db, STEPS_READ_KEY, syncStartedAt);
    await setMeta(db, LAST_SYNC_KEY, syncStartedAt);
  });

  return {
    workouts: activityRows.length,
    sleepNights: sleepRows.length,
    measurements: measurementCount,
    stepDays: stepRows.length,
    since: localDate(since),
  };
}
