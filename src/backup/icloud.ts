/**
 * Private backup to the user's own iCloud Drive (iOS).
 *
 * Writes the same open JSON as "Export all data" into the app's iCloud Drive folder ("Health Buddy" in the
 * Files app), so the user can see and keep their backups. Nothing goes to a server of ours. A new phone
 * signed in to the same Apple ID can restore from it; restore merges, so it never deletes anything.
 */
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { CloudStorage, CloudStorageScope } from 'react-native-cloud-storage';
import { buildExport, importExport, parseExport, type ImportResult } from '../data/exportImport';
import { getMeta, setMeta } from '../data/repo';

const DIR = '/Backups';
const SCOPE = CloudStorageScope.Documents;
/** Daily backups kept; older ones are removed. */
const KEEP = 3;
const AUTO_EVERY_MS = 24 * 3600_000;

const ENABLED_KEY = 'backup.icloud.enabled';
const LAST_KEY = 'backup.icloud.last';

const nameFor = (d: Date) => `health-buddy-backup-${d.toISOString().slice(0, 10)}.json`;
const isBackup = (n: string) => /^health-buddy-backup-\d{4}-\d{2}-\d{2}\.json$/.test(n);

export async function iCloudAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await CloudStorage.isCloudAvailable();
  } catch {
    return false;
  }
}

export async function getBackupSettings(db: SQLiteDatabase) {
  return {
    enabled: (await getMeta(db, ENABLED_KEY)) === '1',
    last: await getMeta(db, LAST_KEY),
  };
}

export async function setAutoBackup(db: SQLiteDatabase, enabled: boolean) {
  await setMeta(db, ENABLED_KEY, enabled ? '1' : '0');
}

/** Backups in iCloud, newest first. */
export async function listBackups(): Promise<string[]> {
  if (!(await CloudStorage.exists(DIR, SCOPE))) return [];
  const names = (await CloudStorage.readdir(DIR, SCOPE)).filter(isBackup);
  return names.sort().reverse();
}

export async function backupNow(db: SQLiteDatabase): Promise<{ file: string; bytes: number }> {
  if (!(await iCloudAvailable())) throw new Error('iCloud is not available. Check that you are signed in to iCloud and that iCloud Drive is on.');
  if (!(await CloudStorage.exists(DIR, SCOPE))) await CloudStorage.mkdir(DIR, SCOPE);

  const json = JSON.stringify(await buildExport(db));
  const file = nameFor(new Date());
  await CloudStorage.writeFile(`${DIR}/${file}`, json, { scope: SCOPE, mimeType: 'application/json' });

  // Keep the newest few; one file per day, so a second backup on the same day just replaces it.
  const all = await listBackups();
  for (const old of all.slice(KEEP)) {
    try { await CloudStorage.unlink(`${DIR}/${old}`, SCOPE); } catch { /* already gone */ }
  }

  await setMeta(db, LAST_KEY, new Date().toISOString());
  return { file, bytes: json.length };
}

/** Called when the app opens: backs up at most once a day, only if the user turned it on. Never throws. */
export async function autoBackup(db: SQLiteDatabase): Promise<void> {
  try {
    const { enabled, last } = await getBackupSettings(db);
    if (!enabled) return;
    if (last && Date.now() - new Date(last).getTime() < AUTO_EVERY_MS) return;
    await backupNow(db);
  } catch {
    // Quiet: More → iCloud backup shows the last backup time, and "Back up now" shows errors.
  }
}

/** Merges a backup into the phone's data. Existing data is kept; newer rows win. */
export async function restoreBackup(db: SQLiteDatabase, file: string): Promise<ImportResult> {
  const path = `${DIR}/${file}`;
  // On a new phone the file may exist in iCloud without being downloaded yet.
  try { await CloudStorage.downloadFile(path, SCOPE); } catch { /* already local */ }
  const text = await CloudStorage.readFile(path, SCOPE);
  return importExport(db, parseExport(text));
}
