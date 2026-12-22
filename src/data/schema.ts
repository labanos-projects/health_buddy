/**
 * Data model for Health Buddy.
 *
 * Design rules (see docs/PRIVACY.md):
 * - Every row has a UUID `id`, so data can later be merged across devices
 *   (iCloud / Google Drive sync) and re-imported without collisions.
 * - Every row has `createdAt` / `updatedAt` (ISO strings) so "newest wins" merging works.
 * - `source` records where a row came from (manual entry, Apple Health, Health Connect, import).
 * - Plain types that serialise 1:1 to JSON: the export format IS this model.
 */

export type Source = 'manual' | 'apple_health' | 'health_connect' | 'garmin_export' | 'import';

export interface BaseRow {
  id: string;
  createdAt: string;
  updatedAt: string;
  source: Source;
}

/** A training session, game, round of golf, walk … */
export interface Activity extends BaseRow {
  /** Local date of the activity, YYYY-MM-DD */
  date: string;
  /** Free-text type such as "running", "golf", "gym", "soccer" */
  type: string;
  durationMin: number | null;
  distanceKm: number | null;
  note: string | null;
  /** App/device that recorded it, e.g. "Connect" (Garmin) for Apple Health imports. Null for manual entries. */
  origin?: string | null;
  /** Exact start time (ISO, UTC) when known. Used to spot the same workout arriving from two sources. */
  startAt?: string | null;
  /** Average heart rate during the activity (bpm), when known */
  avgHr?: number | null;
}

/** A single body measurement such as weight, resting HR or VO2max */
export interface Measurement extends BaseRow {
  date: string;
  kind: string; // e.g. "weight", "resting_hr", "vo2max", "waist"
  value: number;
  unit: string; // e.g. "kg", "bpm", "ml/kg/min", "cm"
  origin?: string | null;
}

/** One night of sleep, assigned to the date you woke up. Minutes per stage. */
export interface SleepNight extends BaseRow {
  /** Local date of waking up, YYYY-MM-DD */
  date: string;
  asleepMin: number;
  deepMin: number | null;
  remMin: number | null;
  coreMin: number | null;
  awakeMin: number | null;
  /** ISO timestamps of first and last sleep sample */
  startAt: string;
  endAt: string;
  origin?: string | null;
}

export type GoalStatus = 'active' | 'done' | 'dropped';

/**
 * What a goal tracks automatically. null = a free-text goal (no tracking).
 * - sleep:    average minutes asleep per night in a week >= target
 * - steps:    average steps per day in a week >= target
 * - activity: number of days with an activity of `activityType` in a week >= target
 * - pulse:    minutes of activities whose average heart rate is >= 70% of max (220 - age), any sport
 * - vigorous / intensity: Garmin intensity minutes (kept for goals created in 0.7.0; not offered for new goals)
 */
export type GoalMetric = 'sleep' | 'steps' | 'activity' | 'pulse' | 'vigorous' | 'intensity';

/**
 * A habit / challenge goal: answered with a daily yes/no check-in instead of tracked from data.
 * E.g. "No sugar" every day for 30 days, "Back stretches" every 2 days for 6 weeks.
 * The period is split into blocks of `everyDays`; a block is kept when it has at least one "yes".
 */
export const HABIT = 'habit' as const;
export type GoalKind = GoalMetric | typeof HABIT;

export interface Goal extends BaseRow {
  title: string;
  why: string | null;
  targetDate: string | null;
  status: GoalStatus;
  metric?: GoalKind | null;
  target?: number | null;
  /** Activity goals: the activity. Habit goals: a brain game ("sudoku") that answers the check-in when it's solved. */
  activityType?: string | null;
  /** Habit goals: check-in needed once every N days (1 = daily) */
  everyDays?: number | null;
  /** Habit goals: length of the challenge in days (grows when extended) */
  lengthDays?: number | null;
  /** Habit goals: first day, YYYY-MM-DD */
  startDate?: string | null;
}

/** A yes/no answer to a habit goal for one day. One per goal and date. */
export interface CheckIn extends BaseRow {
  goalId: string;
  date: string;
  done: boolean;
}

/** A round of golf from a scorecard (Garmin Golf). */
export interface GolfRound extends BaseRow {
  date: string;
  course: string | null;
  holes: number;
  strokes: number | null;
  /** "STROKE_PLAY" or "STABLEFORD" */
  scoreType: string | null;
  stableford: number | null;
  handicap: number | null;
  tee: string | null;
  rating: number | null;
  slope: number | null;
  origin?: string | null;
}

/** One brain-game puzzle, finished or still in progress. */
export interface GamePlay extends BaseRow {
  /** e.g. "sudoku" */
  game: string;
  /** e.g. "easy" */
  level: string;
  /** The puzzle and how far it has come; its shape depends on the game (see src/games/) */
  state: object;
  /** Time spent playing */
  seconds: number;
  hints: number;
  /** When it was solved (ISO), null while in progress */
  completedAt: string | null;
  /** Local date it was solved, YYYY-MM-DD */
  date: string | null;
}

export type WorkoutMode = 'timed' | 'sets';

export interface WorkoutItem {
  /** Slug of a built-in or custom exercise */
  exercise: string;
  /** Sets workouts only */
  sets?: number;
  /** Repetitions per set, or seconds when `unit` is "sec" (holds) */
  reps?: number;
  unit?: 'reps' | 'sec';
}

/** A workout the user saved. The ready-made ones live in src/workouts/library.ts. */
export interface Workout extends BaseRow {
  name: string;
  description: string | null;
  category: string;
  mode: WorkoutMode;
  /** Timed workouts: seconds of work per exercise */
  workSec: number;
  /** Seconds of rest between exercises (timed) or sets */
  restSec: number;
  items: WorkoutItem[];
}

/** An exercise that isn't built in, invented by the workout composer. */
export interface CustomExercise extends BaseRow {
  slug: string;
  name: string;
  description: string;
  category: string;
  muscles: string[];
}

/** A finished weekly check-in: what was suggested for the week after, and whether the user took it on. */
export interface WeeklyReview extends BaseRow {
  /** Monday of the week that was reviewed, YYYY-MM-DD */
  week: string;
  focus: string;
  /** Goal id, "sleep" / "steps" / "pulse", or "none" */
  focusKey: string;
  accepted: boolean;
}

export interface AllData {
  activities: Activity[];
  measurements: Measurement[];
  goals: Goal[];
  sleep: SleepNight[];
  golfRounds: GolfRound[];
  checkIns: CheckIn[];
  gamePlays: GamePlay[];
  workouts: Workout[];
  customExercises: CustomExercise[];
  weeklyReviews: WeeklyReview[];
}

/**
 * SQLite migrations. Index + 1 = schema version stored in PRAGMA user_version.
 * Never edit an existing migration — always append a new one.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE activities (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    duration_min REAL,
    distance_km REAL,
    note TEXT
  );
  CREATE INDEX idx_activities_date ON activities(date);

  CREATE TABLE measurements (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    date TEXT NOT NULL,
    kind TEXT NOT NULL,
    value REAL NOT NULL,
    unit TEXT NOT NULL
  );
  CREATE INDEX idx_measurements_kind_date ON measurements(kind, date);

  CREATE TABLE goals (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    why TEXT,
    target_date TEXT,
    status TEXT NOT NULL
  );
  `,
  // 2: Apple Health import: sleep, origin of imported rows, small key/value store for app state
  `
  ALTER TABLE activities ADD COLUMN origin TEXT;
  ALTER TABLE measurements ADD COLUMN origin TEXT;

  CREATE TABLE sleep_nights (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    date TEXT NOT NULL,
    asleep_min REAL NOT NULL,
    deep_min REAL,
    rem_min REAL,
    core_min REAL,
    awake_min REAL,
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    origin TEXT
  );
  CREATE INDEX idx_sleep_date ON sleep_nights(date);

  -- App state such as last sync time. Not user data, not exported.
  CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
  `,
  // 3: Garmin export import: golf rounds, exact start times for de-duplicating workouts across sources
  `
  ALTER TABLE activities ADD COLUMN start_at TEXT;
  CREATE INDEX idx_activities_start ON activities(start_at);

  CREATE TABLE golf_rounds (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    date TEXT NOT NULL,
    course TEXT,
    holes INTEGER NOT NULL,
    strokes INTEGER,
    score_type TEXT,
    stableford INTEGER,
    handicap REAL,
    tee TEXT,
    rating REAL,
    slope INTEGER,
    origin TEXT
  );
  CREATE INDEX idx_golf_date ON golf_rounds(date);

  -- Re-read Apple Health once (2 years) so existing workouts get their start time.
  DELETE FROM meta WHERE key = 'appleHealth.lastSync';
  `,
  // 4: goals that track themselves
  `
  ALTER TABLE goals ADD COLUMN metric TEXT;
  ALTER TABLE goals ADD COLUMN target REAL;
  ALTER TABLE goals ADD COLUMN activity_type TEXT;
  `,
  // 5: average heart rate per activity (for "pulse up" goals)
  `
  ALTER TABLE activities ADD COLUMN avg_hr REAL;
  -- Re-read Apple Health once so workouts get their average heart rate.
  DELETE FROM meta WHERE key = 'appleHealth.lastSync';
  `,
  // 6: habit goals with daily yes/no check-ins
  `
  ALTER TABLE goals ADD COLUMN every_days INTEGER;
  ALTER TABLE goals ADD COLUMN length_days INTEGER;
  ALTER TABLE goals ADD COLUMN start_date TEXT;

  CREATE TABLE check_ins (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    goal_id TEXT NOT NULL,
    date TEXT NOT NULL,
    done INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX idx_check_ins_goal_date ON check_ins(goal_id, date);
  `,
  // 7: brain games (state is JSON)
  `
  CREATE TABLE game_plays (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    game TEXT NOT NULL,
    level TEXT NOT NULL,
    state TEXT NOT NULL,
    seconds REAL NOT NULL,
    hints INTEGER NOT NULL,
    completed_at TEXT,
    date TEXT
  );
  CREATE INDEX idx_game_plays_game ON game_plays(game, updated_at);
  `,
  // 8: saved workouts and exercises made by the composer (items and muscles are JSON)
  `
  CREATE TABLE workouts (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL,
    mode TEXT NOT NULL,
    work_sec INTEGER NOT NULL,
    rest_sec INTEGER NOT NULL,
    items TEXT NOT NULL
  );

  CREATE TABLE custom_exercises (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    muscles TEXT NOT NULL
  );
  CREATE UNIQUE INDEX idx_custom_exercises_slug ON custom_exercises(slug);
  `,
  // 9: weekly check-in
  `
  CREATE TABLE weekly_reviews (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source TEXT NOT NULL,
    week TEXT NOT NULL,
    focus TEXT NOT NULL,
    focus_key TEXT NOT NULL,
    accepted INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX idx_weekly_reviews_week ON weekly_reviews(week);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;
