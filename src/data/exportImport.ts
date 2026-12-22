/**
 * Export / import of ALL user data as one open JSON file.
 *
 * The user owns this file: it can be saved anywhere via the share sheet (Files, iCloud Drive,
 * Google Drive, mail …), read by any tool, and imported back into the app on any device.
 * The same format will be used for cloud backup (roadmap step 4) and for MCP (step 6).
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import type { Activity, AllData, CheckIn, CustomExercise, GamePlay, Goal, GolfRound, Measurement, SleepNight, WeeklyReview, Workout } from './schema';
import { SCHEMA_VERSION } from './schema';
import {
  findDuplicateActivity, readAll, upsertActivity, upsertCheckIn, upsertExercise, upsertGoal, upsertGolfRound, upsertImportedMeasurement, upsertPlay, upsertSleep, upsertWeeklyReview, upsertWorkout,
} from './repo';

export const EXPORT_FORMAT = 'health_buddy_export';
/**
 * 2: adds `sleep` and `origin`. 3: adds `golfRounds` and activity `startAt`.
 * 4: adds habit goals (`everyDays`, `lengthDays`, `startDate`) and `checkIns`. 5: adds `gamePlays` (brain games).
 * 6: adds `workouts` and `customExercises`. 7: adds `weeklyReviews`.
 * Older files still import.
 */
export const EXPORT_FORMAT_VERSION = 7;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  data: AllData;
}

export async function buildExport(db: SQLiteDatabase): Promise<ExportFile> {
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: await readAll(db),
  };
}

/** Writes the export to a temp file and opens the system share sheet. */
export async function exportAndShare(db: SQLiteDatabase): Promise<void> {
  const payload = await buildExport(db);
  const stamp = payload.exportedAt.slice(0, 10);
  const file = new File(Paths.cache, `health-buddy-export-${stamp}.json`);
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(payload, null, 2));

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Export Health Buddy data',
    UTI: 'public.json',
  });
}

export interface ImportResult {
  added: number;
  updated: number;
  skipped: number;
}

/** Validates an export file's shape. Throws a readable error if it isn't one of ours. */
export function parseExport(text: string): ExportFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const f = json as Partial<ExportFile>;
  if (f?.format !== EXPORT_FORMAT || !f.data) {
    throw new Error('This is not a Health Buddy export file.');
  }
  if ((f.formatVersion ?? 0) > EXPORT_FORMAT_VERSION) {
    throw new Error('This export was made by a newer version of the app. Please update first.');
  }
  return {
    ...(f as ExportFile),
    data: {
      activities: f.data.activities ?? [],
      measurements: f.data.measurements ?? [],
      goals: f.data.goals ?? [],
      sleep: f.data.sleep ?? [],
      golfRounds: f.data.golfRounds ?? [],
      checkIns: f.data.checkIns ?? [],
      gamePlays: f.data.gamePlays ?? [],
      workouts: f.data.workouts ?? [],
      customExercises: f.data.customExercises ?? [],
      weeklyReviews: f.data.weeklyReviews ?? [],
    },
  };
}

/**
 * Merges an export into the local database. Rows are matched by id;
 * the newest `updatedAt` wins, so importing the same file twice is harmless.
 */
export async function importExport(db: SQLiteDatabase, file: ExportFile): Promise<ImportResult> {
  const result: ImportResult = { added: 0, updated: 0, skipped: 0 };

  async function merge<T extends { id: string; updatedAt: string }>(
    table: string,
    rows: T[],
    upsert: (db: SQLiteDatabase, row: T) => Promise<void>,
  ) {
    for (const row of rows) {
      const existing = await db.getFirstAsync<{ updated_at: string }>(
        `SELECT updated_at FROM ${table} WHERE id = ?`, row.id,
      );
      if (!existing) {
        await upsert(db, row);
        result.added++;
      } else if (existing.updated_at < row.updatedAt) {
        await upsert(db, row);
        result.updated++;
      } else {
        result.skipped++;
      }
    }
  }

  // Activities that are the same workout as one already here (e.g. from Apple Health) are skipped,
  // and daily values replace another source's value for that day.
  const upsertActivityOnce = async (db: SQLiteDatabase, a: Activity) => {
    if (await findDuplicateActivity(db, a)) { result.added--; result.skipped++; return; }
    await upsertActivity(db, a);
  };

  await db.withTransactionAsync(async () => {
    await merge<Activity>('activities', file.data.activities, upsertActivityOnce);
    await merge<Measurement>('measurements', file.data.measurements, upsertImportedMeasurement);
    await merge<Goal>('goals', file.data.goals, upsertGoal);
    await merge<SleepNight>('sleep_nights', file.data.sleep, upsertSleep);
    await merge<GolfRound>('golf_rounds', file.data.golfRounds, upsertGolfRound);
    await merge<CheckIn>('check_ins', file.data.checkIns, upsertCheckIn);
    await merge<GamePlay>('game_plays', file.data.gamePlays, upsertPlay);
    await merge<Workout>('workouts', file.data.workouts, upsertWorkout);
    await merge<CustomExercise>('custom_exercises', file.data.customExercises, upsertExercise);
    await merge<WeeklyReview>('weekly_reviews', file.data.weeklyReviews, upsertWeeklyReview);
  });
  return result;
}

/** Lets the user pick an export file and imports it. Returns null if they cancelled. */
export async function pickAndImport(db: SQLiteDatabase): Promise<ImportResult | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'public.json', '*/*'],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets?.length) return null;
  const text = await new File(picked.assets[0].uri).text();
  return importExport(db, parseExport(text));
}
