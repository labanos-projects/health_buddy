/**
 * Apple Health import (read-only).
 *
 * Reads workouts, sleep, weight, resting heart rate and VO2max from HealthKit into the on-device database.
 * Nothing leaves the phone. Garmin data arrives here via Garmin Connect → Apple Health.
 *
 * Idempotent: rows imported from Apple Health use the HealthKit sample UUID as their id (sleep nights get a
 * stable id per date), so syncing again updates rows instead of duplicating them.
 */
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import {
  WorkoutActivityType,
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryWorkoutSamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';
import type { Activity, Measurement } from '../data/schema';
import { buildSleepNights, localDate } from './sleep';
import { getMeta, setMeta, upsertActivity, upsertMeasurement, upsertSleep } from '../data/repo';

const LAST_SYNC_KEY = 'appleHealth.lastSync';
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
  since: string;
}

// ---------- helpers ----------


/** Stable UUID-shaped id derived from a string, for rows that HealthKit has no single UUID for. */
async function stableId(key: string): Promise<string> {
  const h = await digestStringAsync(CryptoDigestAlgorithm.SHA256, key);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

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

  const sleepRows = await buildSleepNights(sleepSamples, now, (date) => stableId(`apple_health:sleep:${date}`));

  await db.withTransactionAsync(async () => {
    for (const a of activityRows) await upsertActivity(db, a);
    for (const m of measurementRows) { await upsertMeasurement(db, m); measurementCount++; }
    for (const n of sleepRows) await upsertSleep(db, n);
    await setMeta(db, LAST_SYNC_KEY, syncStartedAt);
  });

  return {
    workouts: activityRows.length,
    sleepNights: sleepRows.length,
    measurements: measurementCount,
    since: localDate(since),
  };
}
