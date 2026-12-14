/**
 * "Import Garmin export": the user picks the zip from Garmin's "Export your data" email, and everything the app
 * understands is read on the phone and stored locally. Only the needed JSON files are read from the zip.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import * as DocumentPicker from 'expo-document-picker';
import { File, FileMode } from 'expo-file-system';
import { strFromU8 } from 'fflate';
import { stableId } from '../data/ids';
import { upsertGolfRound, upsertImportedActivity, upsertImportedMeasurement, upsertSleep } from '../data/repo';
import { GarminExportParser, kindOf } from './parse';
import { listEntries, readEntry, type RandomAccess } from './zip';

export interface GarminImportResult {
  activities: number;
  duplicatesSkipped: number;
  sleepNights: number;
  measurements: number;
  golfRounds: number;
  from: string | null;
  to: string | null;
}

export type Progress = (message: string) => void;

/** Lets the user pick the export zip. Returns null if they cancelled. */
export async function pickGarminExport(): Promise<string | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/zip', 'public.zip-archive', '*/*'],
    copyToCacheDirectory: true,
  });
  if (picked.canceled || !picked.assets?.length) return null;
  return picked.assets[0].uri;
}

export async function importGarminExport(db: SQLiteDatabase, uri: string, progress: Progress): Promise<GarminImportResult> {
  const file = new File(uri);
  const handle = file.open(FileMode.ReadOnly);
  const ra: RandomAccess = {
    size: handle.size ?? file.size,
    async read(offset, length) {
      handle.offset = offset;
      const out = new Uint8Array(length);
      let got = 0;
      while (got < length) {
        const chunk = await handle.readBytes(Math.min(length - got, 16 * 1024 * 1024));
        if (!chunk.length) break;
        out.set(chunk, got);
        got += chunk.length;
      }
      return got === length ? out : out.subarray(0, got);
    },
  };

  const now = new Date().toISOString();
  const parser = new GarminExportParser(now);
  try {
    progress('Reading the export…');
    const entries = (await listEntries(ra)).filter((e) => kindOf(e.name));
    if (!entries.length) {
      throw new Error("This doesn't look like a Garmin export. Pick the zip file from Garmin's “Your data” email.");
    }
    let i = 0;
    for (const e of entries) {
      i++;
      if (i % 5 === 0 || i === entries.length) progress(`Reading files ${i} of ${entries.length}…`);
      const json = JSON.parse(strFromU8(await readEntry(ra, e)));
      parser.add(kindOf(e.name)!, json);
    }
  } finally {
    handle.close();
  }

  progress('Preparing…');
  const data = await parser.result(stableId);

  const result: GarminImportResult = {
    activities: 0, duplicatesSkipped: 0, sleepNights: data.sleep.length, measurements: data.measurements.length,
    golfRounds: data.golfRounds.length,
    from: data.activities[0]?.date ?? data.measurements[0]?.date ?? null,
    to: data.activities.at(-1)?.date ?? data.measurements.at(-1)?.date ?? null,
  };

  const total = data.activities.length + data.measurements.length + data.sleep.length + data.golfRounds.length;
  let done = 0;
  const tick = () => { if (++done % 500 === 0) progress(`Saving ${done} of ${total}…`); };

  await db.withTransactionAsync(async () => {
    for (const a of data.activities) {
      if (await upsertImportedActivity(db, a)) result.activities++; else result.duplicatesSkipped++;
      tick();
    }
    for (const m of data.measurements) { await upsertImportedMeasurement(db, m); tick(); }
    for (const n of data.sleep) { await upsertSleep(db, n); tick(); }
    for (const g of data.golfRounds) { await upsertGolfRound(db, g); tick(); }
  });

  // The picked zip was copied into the app's cache; don't keep hundreds of MB around.
  try { if (file.exists) file.delete(); } catch { /* not ours to delete, or already gone */ }
  return result;
}
