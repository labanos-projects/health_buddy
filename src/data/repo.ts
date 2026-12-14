import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { Activity, AllData, Goal, GoalStatus, Measurement, SleepNight, Source } from './schema';

const now = () => new Date().toISOString();

export const today = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// ---------- row mappers (snake_case in SQLite, camelCase in the app/export) ----------

type ActivityRow = {
  id: string; created_at: string; updated_at: string; source: Source;
  date: string; type: string; duration_min: number | null; distance_km: number | null; note: string | null;
  origin: string | null;
};
type MeasurementRow = {
  id: string; created_at: string; updated_at: string; source: Source;
  date: string; kind: string; value: number; unit: string; origin: string | null;
};
type GoalRow = {
  id: string; created_at: string; updated_at: string; source: Source;
  title: string; why: string | null; target_date: string | null; status: GoalStatus;
};

const toActivity = (r: ActivityRow): Activity => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  date: r.date, type: r.type, durationMin: r.duration_min, distanceKm: r.distance_km, note: r.note,
  origin: r.origin,
});
const toMeasurement = (r: MeasurementRow): Measurement => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  date: r.date, kind: r.kind, value: r.value, unit: r.unit, origin: r.origin,
});
const toGoal = (r: GoalRow): Goal => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  title: r.title, why: r.why, targetDate: r.target_date, status: r.status,
});

// ---------- activities ----------

export type NewActivity = Pick<Activity, 'date' | 'type'> &
  Partial<Pick<Activity, 'durationMin' | 'distanceKm' | 'note' | 'source'>>;

export async function addActivity(db: SQLiteDatabase, a: NewActivity): Promise<Activity> {
  const ts = now();
  const row: Activity = {
    id: randomUUID(), createdAt: ts, updatedAt: ts, source: a.source ?? 'manual',
    date: a.date, type: a.type.trim(), durationMin: a.durationMin ?? null,
    distanceKm: a.distanceKm ?? null, note: a.note?.trim() || null,
  };
  await upsertActivity(db, row);
  return row;
}

export async function upsertActivity(db: SQLiteDatabase, a: Activity) {
  await db.runAsync(
    `INSERT OR REPLACE INTO activities
     (id, created_at, updated_at, source, date, type, duration_min, distance_km, note, origin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    a.id, a.createdAt, a.updatedAt, a.source, a.date, a.type, a.durationMin, a.distanceKm, a.note,
    a.origin ?? null,
  );
}

export async function listActivities(db: SQLiteDatabase, limit = 100): Promise<Activity[]> {
  const rows = await db.getAllAsync<ActivityRow>(
    'SELECT * FROM activities ORDER BY date DESC, created_at DESC LIMIT ?', limit,
  );
  return rows.map(toActivity);
}

export async function deleteActivity(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM activities WHERE id = ?', id);
}

// ---------- measurements ----------

export type NewMeasurement = Pick<Measurement, 'date' | 'kind' | 'value' | 'unit'> &
  Partial<Pick<Measurement, 'source'>>;

export async function addMeasurement(db: SQLiteDatabase, m: NewMeasurement): Promise<Measurement> {
  const ts = now();
  const row: Measurement = {
    id: randomUUID(), createdAt: ts, updatedAt: ts, source: m.source ?? 'manual',
    date: m.date, kind: m.kind, value: m.value, unit: m.unit,
  };
  await upsertMeasurement(db, row);
  return row;
}

export async function upsertMeasurement(db: SQLiteDatabase, m: Measurement) {
  await db.runAsync(
    `INSERT OR REPLACE INTO measurements
     (id, created_at, updated_at, source, date, kind, value, unit, origin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    m.id, m.createdAt, m.updatedAt, m.source, m.date, m.kind, m.value, m.unit, m.origin ?? null,
  );
}

export async function listMeasurements(db: SQLiteDatabase, kind?: string): Promise<Measurement[]> {
  const rows = kind
    ? await db.getAllAsync<MeasurementRow>('SELECT * FROM measurements WHERE kind = ? ORDER BY date DESC', kind)
    : await db.getAllAsync<MeasurementRow>('SELECT * FROM measurements ORDER BY date DESC');
  return rows.map(toMeasurement);
}

// ---------- goals ----------

export async function addGoal(
  db: SQLiteDatabase,
  g: { title: string; why?: string | null; targetDate?: string | null },
): Promise<Goal> {
  const ts = now();
  const row: Goal = {
    id: randomUUID(), createdAt: ts, updatedAt: ts, source: 'manual',
    title: g.title.trim(), why: g.why?.trim() || null, targetDate: g.targetDate || null, status: 'active',
  };
  await upsertGoal(db, row);
  return row;
}

export async function upsertGoal(db: SQLiteDatabase, g: Goal) {
  await db.runAsync(
    `INSERT OR REPLACE INTO goals
     (id, created_at, updated_at, source, title, why, target_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    g.id, g.createdAt, g.updatedAt, g.source, g.title, g.why, g.targetDate, g.status,
  );
}

export async function setGoalStatus(db: SQLiteDatabase, id: string, status: GoalStatus) {
  await db.runAsync('UPDATE goals SET status = ?, updated_at = ? WHERE id = ?', status, now(), id);
}

export async function listGoals(db: SQLiteDatabase): Promise<Goal[]> {
  const rows = await db.getAllAsync<GoalRow>(
    `SELECT * FROM goals ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, created_at DESC`,
  );
  return rows.map(toGoal);
}

// ---------- sleep ----------

type SleepRow = {
  id: string; created_at: string; updated_at: string; source: Source; date: string;
  asleep_min: number; deep_min: number | null; rem_min: number | null; core_min: number | null;
  awake_min: number | null; start_at: string; end_at: string; origin: string | null;
};

const toSleep = (r: SleepRow): SleepNight => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source, date: r.date,
  asleepMin: r.asleep_min, deepMin: r.deep_min, remMin: r.rem_min, coreMin: r.core_min,
  awakeMin: r.awake_min, startAt: r.start_at, endAt: r.end_at, origin: r.origin,
});

export async function upsertSleep(db: SQLiteDatabase, n: SleepNight) {
  await db.runAsync(
    `INSERT OR REPLACE INTO sleep_nights
     (id, created_at, updated_at, source, date, asleep_min, deep_min, rem_min, core_min, awake_min, start_at, end_at, origin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    n.id, n.createdAt, n.updatedAt, n.source, n.date, n.asleepMin, n.deepMin, n.remMin, n.coreMin,
    n.awakeMin, n.startAt, n.endAt, n.origin ?? null,
  );
}

export async function listSleep(db: SQLiteDatabase, limit = 30): Promise<SleepNight[]> {
  const rows = await db.getAllAsync<SleepRow>('SELECT * FROM sleep_nights ORDER BY date DESC LIMIT ?', limit);
  return rows.map(toSleep);
}

// ---------- app state (not user data, not exported) ----------

export async function getMeta(db: SQLiteDatabase, key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string | null }>('SELECT value FROM meta WHERE key = ?', key);
  return r?.value ?? null;
}

export async function setMeta(db: SQLiteDatabase, key: string, value: string | null) {
  await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
}

// ---------- everything ----------

export async function readAll(db: SQLiteDatabase): Promise<AllData> {
  const [activities, measurements, goals, sleep] = await Promise.all([
    db.getAllAsync<ActivityRow>('SELECT * FROM activities ORDER BY date'),
    db.getAllAsync<MeasurementRow>('SELECT * FROM measurements ORDER BY date'),
    db.getAllAsync<GoalRow>('SELECT * FROM goals ORDER BY created_at'),
    db.getAllAsync<SleepRow>('SELECT * FROM sleep_nights ORDER BY date'),
  ]);
  return {
    activities: activities.map(toActivity),
    measurements: measurements.map(toMeasurement),
    goals: goals.map(toGoal),
    sleep: sleep.map(toSleep),
  };
}

export async function deleteEverything(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    await db.execAsync(
      'DELETE FROM activities; DELETE FROM measurements; DELETE FROM goals; DELETE FROM sleep_nights; DELETE FROM meta;',
    );
  });
}

export async function counts(db: SQLiteDatabase) {
  const r = await db.getFirstAsync<{ a: number; m: number; g: number; s: number }>(
    `SELECT (SELECT COUNT(*) FROM activities) AS a,
            (SELECT COUNT(*) FROM measurements) AS m,
            (SELECT COUNT(*) FROM goals) AS g,
            (SELECT COUNT(*) FROM sleep_nights) AS s`,
  );
  return { activities: r?.a ?? 0, measurements: r?.m ?? 0, goals: r?.g ?? 0, sleep: r?.s ?? 0 };
}
