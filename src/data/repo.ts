import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { Activity, AllData, Goal, GoalStatus, Measurement, Source } from './schema';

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
};
type MeasurementRow = {
  id: string; created_at: string; updated_at: string; source: Source;
  date: string; kind: string; value: number; unit: string;
};
type GoalRow = {
  id: string; created_at: string; updated_at: string; source: Source;
  title: string; why: string | null; target_date: string | null; status: GoalStatus;
};

const toActivity = (r: ActivityRow): Activity => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  date: r.date, type: r.type, durationMin: r.duration_min, distanceKm: r.distance_km, note: r.note,
});
const toMeasurement = (r: MeasurementRow): Measurement => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  date: r.date, kind: r.kind, value: r.value, unit: r.unit,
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
     (id, created_at, updated_at, source, date, type, duration_min, distance_km, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    a.id, a.createdAt, a.updatedAt, a.source, a.date, a.type, a.durationMin, a.distanceKm, a.note,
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
     (id, created_at, updated_at, source, date, kind, value, unit)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    m.id, m.createdAt, m.updatedAt, m.source, m.date, m.kind, m.value, m.unit,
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

// ---------- everything ----------

export async function readAll(db: SQLiteDatabase): Promise<AllData> {
  const [activities, measurements, goals] = await Promise.all([
    db.getAllAsync<ActivityRow>('SELECT * FROM activities ORDER BY date'),
    db.getAllAsync<MeasurementRow>('SELECT * FROM measurements ORDER BY date'),
    db.getAllAsync<GoalRow>('SELECT * FROM goals ORDER BY created_at'),
  ]);
  return {
    activities: activities.map(toActivity),
    measurements: measurements.map(toMeasurement),
    goals: goals.map(toGoal),
  };
}

export async function deleteEverything(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM activities; DELETE FROM measurements; DELETE FROM goals;');
  });
}

export async function counts(db: SQLiteDatabase) {
  const r = await db.getFirstAsync<{ a: number; m: number; g: number }>(
    `SELECT (SELECT COUNT(*) FROM activities) AS a,
            (SELECT COUNT(*) FROM measurements) AS m,
            (SELECT COUNT(*) FROM goals) AS g`,
  );
  return { activities: r?.a ?? 0, measurements: r?.m ?? 0, goals: r?.g ?? 0 };
}
