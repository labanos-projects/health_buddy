/**
 * Trend data for sleep and steps: daily, monthly and yearly averages, straight from SQLite.
 * Averages are per day *with data* (a night without a watch doesn't count as 0 hours of sleep).
 */
import type { SQLiteDatabase } from 'expo-sqlite';

export type Metric = 'sleep' | 'steps';
export type Range = 'days' | 'months' | 'years';

export interface Point {
  key: string; // YYYY-MM-DD, YYYY-MM or YYYY
  value: number; // sleep: minutes asleep; steps: steps
  n: number; // days with data behind the value
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };

/** One row per day with data. Steps leave out today (the day isn't over yet). */
function base(metric: Metric) {
  const today = iso(new Date());
  const rows = metric === 'sleep'
    ? 'SELECT date AS d, asleep_min AS v FROM sleep_nights'
    : "SELECT date AS d, value AS v FROM measurements WHERE kind = 'steps'";
  return { from: `(${rows}) AS t WHERE t.v > 0 ${metric === 'steps' ? `AND t.d < '${today}'` : ''}` };
}

export async function series(db: SQLiteDatabase, metric: Metric, range: Range): Promise<Point[]> {
  const { from } = base(metric);
  if (range === 'days') {
    return db.getAllAsync<Point>(
      `SELECT t.d AS key, t.v AS value, 1 AS n FROM ${from} AND t.d >= ? ORDER BY t.d`, daysAgo(30),
    );
  }
  if (range === 'months') {
    const d = new Date(); d.setMonth(d.getMonth() - 11);
    const fromMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    return db.getAllAsync<Point>(
      `SELECT substr(t.d, 1, 7) AS key, AVG(t.v) AS value, COUNT(*) AS n FROM ${from}
       AND substr(t.d, 1, 7) >= ? GROUP BY key ORDER BY key`, fromMonth,
    );
  }
  return db.getAllAsync<Point>(
    `SELECT substr(t.d, 1, 4) AS key, AVG(t.v) AS value, COUNT(*) AS n FROM ${from} GROUP BY key ORDER BY key`,
  );
}

export interface Summary {
  last7: number | null;
  last30: number | null;
  /** Same 30 days one year earlier */
  last30LastYear: number | null;
  allTime: number | null;
  bestYear: { year: string; value: number } | null;
  firstDate: string | null;
}

async function avg(db: SQLiteDatabase, from: string, start: string, end?: string): Promise<number | null> {
  const r = await db.getFirstAsync<{ a: number | null; n: number }>(
    `SELECT AVG(t.v) AS a, COUNT(*) AS n FROM ${from} AND t.d >= ? ${end ? 'AND t.d < ?' : ''}`,
    ...(end ? [start, end] : [start]),
  );
  return r && r.n > 0 ? r.a : null;
}

export async function summary(db: SQLiteDatabase, metric: Metric): Promise<Summary> {
  const { from } = base(metric);
  const yearAgo = (n: number) => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); d.setDate(d.getDate() - n); return iso(d); };

  const all = await db.getFirstAsync<{ a: number | null; first: string | null }>(
    `SELECT AVG(t.v) AS a, MIN(t.d) AS first FROM ${from}`,
  );
  // Best year: only years with enough data (at least 60 days) so a few days in 2008 don't win.
  const best = await db.getFirstAsync<{ year: string; value: number }>(
    `SELECT substr(t.d, 1, 4) AS year, AVG(t.v) AS value FROM ${from}
     GROUP BY year HAVING COUNT(*) >= 60 ORDER BY value DESC LIMIT 1`,
  );

  return {
    last7: await avg(db, from, daysAgo(7)),
    last30: await avg(db, from, daysAgo(30)),
    last30LastYear: await avg(db, from, yearAgo(30), yearAgo(0)),
    allTime: all?.a ?? null,
    bestYear: best ?? null,
    firstDate: all?.first ?? null,
  };
}

// ---------- formatting ----------

export const formatValue = (metric: Metric, v: number | null | undefined): string => {
  if (v == null || !Number.isFinite(v)) return '–';
  if (metric === 'sleep') {
    const m = Math.round(v);
    return `${Math.floor(m / 60)}:${pad(m % 60)}`;
  }
  return Math.round(v).toLocaleString('en-US');
};

export const unit = (metric: Metric) => (metric === 'sleep' ? 'h asleep' : 'steps/day');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function labelFor(key: string, range: Range, long = false): string {
  if (range === 'years') return key;
  if (range === 'months') {
    const m = MONTHS[Number(key.slice(5, 7)) - 1];
    return long ? `${m} ${key.slice(0, 4)}` : m;
  }
  const d = Number(key.slice(8, 10));
  return long ? `${d} ${MONTHS[Number(key.slice(5, 7)) - 1]}` : String(d);
}
