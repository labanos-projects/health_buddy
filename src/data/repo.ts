import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { Activity, AllData, CheckIn, CustomExercise, GamePlay, Goal, GoalKind, GoalStatus, GolfRound, Measurement, SleepNight, Source, WeeklyReview, Workout, WorkoutMode } from './schema';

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
  origin: string | null; start_at: string | null; avg_hr: number | null;
};
type MeasurementRow = {
  id: string; created_at: string; updated_at: string; source: Source;
  date: string; kind: string; value: number; unit: string; origin: string | null;
};
type GoalRow = {
  id: string; created_at: string; updated_at: string; source: Source;
  title: string; why: string | null; target_date: string | null; status: GoalStatus;
  metric: GoalKind | null; target: number | null; activity_type: string | null;
  every_days: number | null; length_days: number | null; start_date: string | null;
};

const toActivity = (r: ActivityRow): Activity => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  date: r.date, type: r.type, durationMin: r.duration_min, distanceKm: r.distance_km, note: r.note,
  origin: r.origin, startAt: r.start_at, avgHr: r.avg_hr,
});
const toMeasurement = (r: MeasurementRow): Measurement => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  date: r.date, kind: r.kind, value: r.value, unit: r.unit, origin: r.origin,
});
const toGoal = (r: GoalRow): Goal => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  title: r.title, why: r.why, targetDate: r.target_date, status: r.status,
  metric: r.metric, target: r.target, activityType: r.activity_type,
  everyDays: r.every_days, lengthDays: r.length_days, startDate: r.start_date,
});

// ---------- activities ----------

export type NewActivity = Pick<Activity, 'date' | 'type'> &
  Partial<Pick<Activity, 'durationMin' | 'distanceKm' | 'note' | 'source' | 'startAt'>>;

export async function addActivity(db: SQLiteDatabase, a: NewActivity): Promise<Activity> {
  const ts = now();
  const row: Activity = {
    id: randomUUID(), createdAt: ts, updatedAt: ts, source: a.source ?? 'manual',
    date: a.date, type: a.type.trim(), durationMin: a.durationMin ?? null,
    distanceKm: a.distanceKm ?? null, note: a.note?.trim() || null, startAt: a.startAt ?? null,
  };
  await upsertActivity(db, row);
  return row;
}

export async function upsertActivity(db: SQLiteDatabase, a: Activity) {
  await db.runAsync(
    `INSERT OR REPLACE INTO activities
     (id, created_at, updated_at, source, date, type, duration_min, distance_km, note, origin, start_at, avg_hr)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    a.id, a.createdAt, a.updatedAt, a.source, a.date, a.type, a.durationMin, a.distanceKm, a.note,
    a.origin ?? null, a.startAt ?? null, a.avgHr ?? null,
  );
}

/**
 * The same workout can arrive twice: from Apple Health (written there by Garmin Connect) and from a Garmin
 * export. Finds an existing row (with a different id) that is the same workout: start within 3 minutes, or,
 * for rows without a start time, same date and type with a duration within 3 minutes.
 */
export async function findDuplicateActivity(db: SQLiteDatabase, a: Activity): Promise<string | null> {
  if (a.startAt) {
    const t = new Date(a.startAt).getTime();
    const r = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM activities WHERE start_at BETWEEN ? AND ? AND id <> ? LIMIT 1',
      new Date(t - 180_000).toISOString(), new Date(t + 180_000).toISOString(), a.id,
    );
    if (r) return r.id;
  }
  if (a.durationMin != null) {
    const r = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM activities WHERE date = ? AND type = ? AND id <> ? AND start_at IS NULL
       AND source <> 'manual' AND ABS(COALESCE(duration_min, -999) - ?) <= 3 LIMIT 1`,
      a.date, a.type, a.id, a.durationMin,
    );
    if (r) return r.id;
  }
  return null;
}

/** Inserts/updates an imported activity unless the same workout is already there from another source. */
export async function upsertImportedActivity(db: SQLiteDatabase, a: Activity): Promise<boolean> {
  const dup = await findDuplicateActivity(db, a);
  if (dup) {
    // Same workout from another source: keep the existing row, but fill in a heart rate it lacks.
    if (a.avgHr != null) {
      await db.runAsync('UPDATE activities SET avg_hr = ? WHERE id = ? AND avg_hr IS NULL', a.avgHr, dup);
    }
    return false;
  }
  await upsertActivity(db, a);
  return true;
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

/** Daily values: one per kind and date. The newest import replaces what another source had for that day. */
const DAILY_KINDS = new Set(['steps', 'resting_hr', 'vo2max', 'weight', 'moderate_min', 'vigorous_min']);

export async function upsertImportedMeasurement(db: SQLiteDatabase, m: Measurement) {
  if (DAILY_KINDS.has(m.kind)) {
    await db.runAsync(
      "DELETE FROM measurements WHERE kind = ? AND date = ? AND id <> ? AND source <> 'manual'",
      m.kind, m.date, m.id,
    );
  }
  await upsertMeasurement(db, m);
}

export async function listMeasurements(db: SQLiteDatabase, kind?: string, limit = -1): Promise<Measurement[]> {
  const rows = kind
    ? await db.getAllAsync<MeasurementRow>('SELECT * FROM measurements WHERE kind = ? ORDER BY date DESC LIMIT ?', kind, limit)
    : await db.getAllAsync<MeasurementRow>('SELECT * FROM measurements ORDER BY date DESC LIMIT ?', limit);
  return rows.map(toMeasurement);
}

// ---------- goals ----------

export async function addGoal(
  db: SQLiteDatabase,
  g: {
    title: string; why?: string | null; targetDate?: string | null;
    metric?: GoalKind | null; target?: number | null; activityType?: string | null;
    everyDays?: number | null; lengthDays?: number | null; startDate?: string | null;
  },
): Promise<Goal> {
  const ts = now();
  const row: Goal = {
    id: randomUUID(), createdAt: ts, updatedAt: ts, source: 'manual',
    title: g.title.trim(), why: g.why?.trim() || null, targetDate: g.targetDate || null, status: 'active',
    metric: g.metric ?? null, target: g.target ?? null, activityType: g.activityType ?? null,
    everyDays: g.everyDays ?? null, lengthDays: g.lengthDays ?? null, startDate: g.startDate ?? null,
  };
  await upsertGoal(db, row);
  return row;
}

export async function upsertGoal(db: SQLiteDatabase, g: Goal) {
  await db.runAsync(
    `INSERT OR REPLACE INTO goals
     (id, created_at, updated_at, source, title, why, target_date, status, metric, target, activity_type,
      every_days, length_days, start_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    g.id, g.createdAt, g.updatedAt, g.source, g.title, g.why, g.targetDate, g.status,
    g.metric ?? null, g.target ?? null, g.activityType ?? null,
    g.everyDays ?? null, g.lengthDays ?? null, g.startDate ?? null,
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

/** Habit goals: make the challenge longer, e.g. another 30 days after finishing. */
export async function extendGoal(db: SQLiteDatabase, id: string, lengthDays: number, targetDate: string) {
  await db.runAsync(
    "UPDATE goals SET length_days = ?, target_date = ?, status = 'active', updated_at = ? WHERE id = ?",
    lengthDays, targetDate, now(), id,
  );
}

// ---------- habit check-ins ----------

type CheckInRow = {
  id: string; created_at: string; updated_at: string; source: Source; goal_id: string; date: string; done: number;
};

const toCheckIn = (r: CheckInRow): CheckIn => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source,
  goalId: r.goal_id, date: r.date, done: r.done === 1,
});

export async function upsertCheckIn(db: SQLiteDatabase, c: CheckIn) {
  // One answer per goal and day: INSERT OR REPLACE also replaces a row with another id for the same day.
  await db.runAsync(
    `INSERT OR REPLACE INTO check_ins (id, created_at, updated_at, source, goal_id, date, done)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    c.id, c.createdAt, c.updatedAt, c.source, c.goalId, c.date, c.done ? 1 : 0,
  );
}

/** Answer yes/no for a day, or null to clear the answer. */
export async function setCheckIn(db: SQLiteDatabase, goalId: string, date: string, done: boolean | null) {
  if (done == null) {
    await db.runAsync('DELETE FROM check_ins WHERE goal_id = ? AND date = ?', goalId, date);
    return;
  }
  const existing = await db.getFirstAsync<CheckInRow>('SELECT * FROM check_ins WHERE goal_id = ? AND date = ?', goalId, date);
  const ts = now();
  await upsertCheckIn(db, {
    id: existing?.id ?? randomUUID(), createdAt: existing?.created_at ?? ts, updatedAt: ts,
    source: 'manual', goalId, date, done,
  });
}

export async function listCheckIns(db: SQLiteDatabase, goalId: string): Promise<CheckIn[]> {
  const rows = await db.getAllAsync<CheckInRow>('SELECT * FROM check_ins WHERE goal_id = ? ORDER BY date', goalId);
  return rows.map(toCheckIn);
}

// ---------- brain games ----------

type PlayRow = {
  id: string; created_at: string; updated_at: string; source: Source; game: string; level: string; state: string;
  seconds: number; hints: number; completed_at: string | null; date: string | null;
};

const toPlay = (r: PlayRow): GamePlay => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source, game: r.game, level: r.level,
  state: JSON.parse(r.state), seconds: r.seconds, hints: r.hints, completedAt: r.completed_at, date: r.date,
});

export async function upsertPlay(db: SQLiteDatabase, p: GamePlay) {
  await db.runAsync(
    `INSERT OR REPLACE INTO game_plays
     (id, created_at, updated_at, source, game, level, state, seconds, hints, completed_at, date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    p.id, p.createdAt, p.updatedAt, p.source, p.game, p.level, JSON.stringify(p.state), p.seconds, p.hints,
    p.completedAt, p.date,
  );
}

/** Newest first. */
export async function listPlays(db: SQLiteDatabase, game: string): Promise<GamePlay[]> {
  const rows = await db.getAllAsync<PlayRow>('SELECT * FROM game_plays WHERE game = ? ORDER BY updated_at DESC', game);
  return rows.map(toPlay);
}

export async function deletePlay(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM game_plays WHERE id = ?', id);
}

// ---------- workouts ----------

type WorkoutRow = {
  id: string; created_at: string; updated_at: string; source: Source; name: string; description: string | null;
  category: string; mode: WorkoutMode; work_sec: number; rest_sec: number; items: string;
};
type ExerciseRow = {
  id: string; created_at: string; updated_at: string; source: Source; slug: string; name: string; description: string;
  category: string; muscles: string;
};

const toWorkout = (r: WorkoutRow): Workout => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source, name: r.name, description: r.description,
  category: r.category, mode: r.mode, workSec: r.work_sec, restSec: r.rest_sec, items: JSON.parse(r.items),
});
const toExercise = (r: ExerciseRow): CustomExercise => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source, slug: r.slug, name: r.name,
  description: r.description, category: r.category, muscles: JSON.parse(r.muscles),
});

export async function upsertWorkout(db: SQLiteDatabase, w: Workout) {
  await db.runAsync(
    `INSERT OR REPLACE INTO workouts
     (id, created_at, updated_at, source, name, description, category, mode, work_sec, rest_sec, items)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    w.id, w.createdAt, w.updatedAt, w.source, w.name, w.description, w.category, w.mode, w.workSec, w.restSec,
    JSON.stringify(w.items),
  );
}

export async function listWorkouts(db: SQLiteDatabase): Promise<Workout[]> {
  return (await db.getAllAsync<WorkoutRow>('SELECT * FROM workouts ORDER BY updated_at DESC')).map(toWorkout);
}

export async function deleteWorkout(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM workouts WHERE id = ?', id);
}

/** One exercise per slug: a newer one with the same slug replaces the old. */
export async function upsertExercise(db: SQLiteDatabase, e: CustomExercise) {
  await db.runAsync(
    `INSERT OR REPLACE INTO custom_exercises (id, created_at, updated_at, source, slug, name, description, category, muscles)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    e.id, e.createdAt, e.updatedAt, e.source, e.slug, e.name, e.description, e.category, JSON.stringify(e.muscles),
  );
}

export async function listCustomExercises(db: SQLiteDatabase): Promise<CustomExercise[]> {
  return (await db.getAllAsync<ExerciseRow>('SELECT * FROM custom_exercises ORDER BY name')).map(toExercise);
}

// ---------- weekly check-in ----------

type ReviewRow = {
  id: string; created_at: string; updated_at: string; source: Source; week: string; focus: string; focus_key: string; accepted: number;
};
const toReview = (r: ReviewRow): WeeklyReview => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source, week: r.week, focus: r.focus,
  focusKey: r.focus_key, accepted: r.accepted === 1,
});

/** One per week: a newer one replaces the old. */
export async function upsertWeeklyReview(db: SQLiteDatabase, r: WeeklyReview) {
  await db.runAsync(
    `INSERT OR REPLACE INTO weekly_reviews (id, created_at, updated_at, source, week, focus, focus_key, accepted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    r.id, r.createdAt, r.updatedAt, r.source, r.week, r.focus, r.focusKey, r.accepted ? 1 : 0,
  );
}

export async function saveWeeklyReview(db: SQLiteDatabase, r: Pick<WeeklyReview, 'week' | 'focus' | 'focusKey' | 'accepted'>) {
  const ts = now();
  await upsertWeeklyReview(db, { ...r, id: randomUUID(), createdAt: ts, updatedAt: ts, source: 'manual' });
}

export async function listWeeklyReviews(db: SQLiteDatabase, limit = -1): Promise<WeeklyReview[]> {
  return (await db.getAllAsync<ReviewRow>('SELECT * FROM weekly_reviews ORDER BY week DESC LIMIT ?', limit)).map(toReview);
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

/** One night per date: the newest import replaces what another source had for that night. */
export async function upsertSleep(db: SQLiteDatabase, n: SleepNight) {
  await db.runAsync('DELETE FROM sleep_nights WHERE date = ? AND id <> ?', n.date, n.id);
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

// ---------- golf ----------

type GolfRow = {
  id: string; created_at: string; updated_at: string; source: Source; date: string; course: string | null;
  holes: number; strokes: number | null; score_type: string | null; stableford: number | null;
  handicap: number | null; tee: string | null; rating: number | null; slope: number | null; origin: string | null;
};

const toGolf = (r: GolfRow): GolfRound => ({
  id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, source: r.source, date: r.date, course: r.course,
  holes: r.holes, strokes: r.strokes, scoreType: r.score_type, stableford: r.stableford, handicap: r.handicap,
  tee: r.tee, rating: r.rating, slope: r.slope, origin: r.origin,
});

export async function upsertGolfRound(db: SQLiteDatabase, g: GolfRound) {
  await db.runAsync(
    `INSERT OR REPLACE INTO golf_rounds
     (id, created_at, updated_at, source, date, course, holes, strokes, score_type, stableford, handicap, tee, rating, slope, origin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    g.id, g.createdAt, g.updatedAt, g.source, g.date, g.course, g.holes, g.strokes, g.scoreType, g.stableford,
    g.handicap, g.tee, g.rating, g.slope, g.origin ?? null,
  );
}

export async function listGolfRounds(db: SQLiteDatabase, limit = 20): Promise<GolfRound[]> {
  const rows = await db.getAllAsync<GolfRow>('SELECT * FROM golf_rounds ORDER BY date DESC LIMIT ?', limit);
  return rows.map(toGolf);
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
  const [activities, measurements, goals, sleep, golf, checkIns, plays, workouts, exercises, reviews] = await Promise.all([
    db.getAllAsync<ActivityRow>('SELECT * FROM activities ORDER BY date'),
    db.getAllAsync<MeasurementRow>('SELECT * FROM measurements ORDER BY date'),
    db.getAllAsync<GoalRow>('SELECT * FROM goals ORDER BY created_at'),
    db.getAllAsync<SleepRow>('SELECT * FROM sleep_nights ORDER BY date'),
    db.getAllAsync<GolfRow>('SELECT * FROM golf_rounds ORDER BY date'),
    db.getAllAsync<CheckInRow>('SELECT * FROM check_ins ORDER BY date'),
    db.getAllAsync<PlayRow>('SELECT * FROM game_plays ORDER BY created_at'),
    db.getAllAsync<WorkoutRow>('SELECT * FROM workouts ORDER BY created_at'),
    db.getAllAsync<ExerciseRow>('SELECT * FROM custom_exercises ORDER BY created_at'),
    db.getAllAsync<ReviewRow>('SELECT * FROM weekly_reviews ORDER BY week'),
  ]);
  return {
    activities: activities.map(toActivity),
    measurements: measurements.map(toMeasurement),
    goals: goals.map(toGoal),
    sleep: sleep.map(toSleep),
    golfRounds: golf.map(toGolf),
    checkIns: checkIns.map(toCheckIn),
    gamePlays: plays.map(toPlay),
    workouts: workouts.map(toWorkout),
    customExercises: exercises.map(toExercise),
    weeklyReviews: reviews.map(toReview),
  };
}

export async function deleteEverything(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    await db.execAsync(
      'DELETE FROM activities; DELETE FROM measurements; DELETE FROM goals; DELETE FROM sleep_nights; ' +
        'DELETE FROM golf_rounds; DELETE FROM check_ins; DELETE FROM game_plays; DELETE FROM workouts; ' +
        'DELETE FROM custom_exercises; DELETE FROM weekly_reviews; DELETE FROM meta;',
    );
  });
}

export async function counts(db: SQLiteDatabase) {
  const r = await db.getFirstAsync<{ a: number; m: number; g: number; s: number; r: number }>(
    `SELECT (SELECT COUNT(*) FROM activities) AS a,
            (SELECT COUNT(*) FROM measurements) AS m,
            (SELECT COUNT(*) FROM goals) AS g,
            (SELECT COUNT(*) FROM sleep_nights) AS s,
            (SELECT COUNT(*) FROM golf_rounds) AS r`,
  );
  return { activities: r?.a ?? 0, measurements: r?.m ?? 0, goals: r?.g ?? 0, sleep: r?.s ?? 0, golf: r?.r ?? 0 };
}

/** Change a goal's target (e.g. after a few good weeks). */
export async function setGoalTarget(db: SQLiteDatabase, id: string, target: number) {
  await db.runAsync('UPDATE goals SET target = ?, updated_at = ? WHERE id = ?', target, now(), id);
}

/** Activity types the user actually does, most frequent in the last year first. */
export async function frequentActivityTypes(db: SQLiteDatabase, limit = 8): Promise<string[]> {
  const d = new Date(); d.setFullYear(d.getFullYear() - 1);
  const rows = await db.getAllAsync<{ type: string }>(
    `SELECT type, COUNT(*) AS n FROM activities WHERE date >= ? GROUP BY type ORDER BY n DESC LIMIT ?`,
    d.toISOString().slice(0, 10), limit,
  );
  return rows.map((r) => r.type);
}

// ---------- profile (stored as app state; included nowhere else) ----------

export async function getBirthYear(db: SQLiteDatabase): Promise<number | null> {
  const v = await getMeta(db, 'profile.birthYear');
  return v ? Number(v) : null;
}

export async function setBirthYear(db: SQLiteDatabase, year: number) {
  await setMeta(db, 'profile.birthYear', String(year));
}
