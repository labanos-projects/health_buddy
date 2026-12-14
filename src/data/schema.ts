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

export type Source = 'manual' | 'apple_health' | 'health_connect' | 'import';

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
}

/** A single body measurement such as weight, resting HR or VO2max */
export interface Measurement extends BaseRow {
  date: string;
  kind: string; // e.g. "weight", "resting_hr", "vo2max", "waist"
  value: number;
  unit: string; // e.g. "kg", "bpm", "ml/kg/min", "cm"
}

export type GoalStatus = 'active' | 'done' | 'dropped';

export interface Goal extends BaseRow {
  title: string;
  why: string | null;
  targetDate: string | null;
  status: GoalStatus;
}

export interface AllData {
  activities: Activity[];
  measurements: Measurement[];
  goals: Goal[];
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
];

export const SCHEMA_VERSION = MIGRATIONS.length;
