/**
 * Weekly progress for goals that track themselves, computed from data already in the app.
 * Weeks run Monday–Sunday (local dates).
 *
 * - sleep:    average minutes asleep per night with data
 * - steps:    average steps per day with data (today is left out: the day isn't over)
 * - activity: number of DAYS with at least one activity of the type. Days, not activities, because a
 *             single gym visit often shows up as several activities (e.g. HIIT + elliptical + bike).
 * - pulse:    sum of minutes of activities whose average heart rate is >= 70% of max (220 - age that year)
 * - vigorous: sum of vigorous-zone minutes (any sport; golf walking barely counts here)
 * - intensity: sum of moderate + 2 x vigorous minutes (Garmin's intensity minutes; WHO suggests 150/week)
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Goal, GoalMetric } from '../data/schema';
import { describeHabit } from './habit';

export interface WeekValue {
  week: string; // Monday, YYYY-MM-DD
  value: number; // sleep: minutes; steps: steps/day; activity: days
  n: number; // days with data
  hit: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Monday of the week containing `d`. */
export function mondayOf(d = new Date()): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // 0 = Monday
  x.setDate(x.getDate() - dow);
  return iso(x);
}

function addDays(dateIso: string, n: number) {
  const [y, m, d] = dateIso.split('-').map(Number);
  return iso(new Date(y, m - 1, d + n));
}

/** "Pulse up" threshold: 70% of max heart rate, max = 220 - age. */
export const PULSE_SHARE = 0.7;
export const pulseThreshold = (birthYear: number, year = new Date().getFullYear()) =>
  Math.round(PULSE_SHARE * (220 - (year - birthYear)));

/** Rows (date, value) for a metric. SQLite: date(d,'weekday 0','-6 days') = Monday of d's week. */
function source(metric: GoalMetric, today: string, birthYear?: number | null): { sql: string; params: (string | number)[] } {
  switch (metric) {
    case 'pulse':
      return {
        sql: `SELECT date AS d, duration_min AS v FROM activities
              WHERE avg_hr IS NOT NULL AND duration_min > 0
                AND avg_hr >= ${PULSE_SHARE} * (220 - (CAST(substr(date, 1, 4) AS INTEGER) - ?))`,
        params: [birthYear ?? 1970],
      };
    case 'sleep':
      return { sql: 'SELECT date AS d, asleep_min AS v FROM sleep_nights WHERE asleep_min > 0', params: [] as string[] };
    case 'steps':
      return { sql: "SELECT date AS d, value AS v FROM measurements WHERE kind = 'steps' AND value > 0 AND date < ?", params: [today] };
    case 'vigorous':
      return { sql: "SELECT date AS d, value AS v FROM measurements WHERE kind = 'vigorous_min' AND value >= 0", params: [] as string[] };
    case 'intensity':
      return {
        sql: `SELECT date AS d, SUM(CASE kind WHEN 'vigorous_min' THEN 2 * value ELSE value END) AS v
              FROM measurements WHERE kind IN ('moderate_min', 'vigorous_min') GROUP BY date`,
        params: [] as string[],
      };
    case 'activity':
      // Golf also counts scorecard rounds (golf isn't always logged as an activity).
      return {
        sql: `SELECT DISTINCT d, 1 AS v FROM (
                SELECT date AS d FROM activities WHERE type = ?1
                UNION SELECT date AS d FROM golf_rounds WHERE ?1 = 'golf')`,
        params: [] as string[],
      };
  }
}

/**
 * The last `weeks` weeks including the current one (oldest first). Weeks without data are included
 * with value 0 for activity goals (0 days is a real result) and left out for sleep/steps (no data ≠ 0 hours).
 */
export async function weekly(
  db: SQLiteDatabase, goal: Pick<Goal, 'metric' | 'target' | 'activityType'>, weeks = 8, birthYear?: number | null,
): Promise<WeekValue[]> {
  if (!goal.metric || goal.metric === 'habit' || goal.target == null) return [];
  const today = iso(new Date());
  const first = addDays(mondayOf(), -7 * (weeks - 1));
  const metric: GoalMetric = goal.metric;
  const src = source(metric, today, birthYear);
  const params = metric === 'activity' ? [goal.activityType ?? '', first] : [...src.params, first];
  const agg = isSum(metric) ? 'SUM(t.v)' : 'AVG(t.v)';

  const rows = await db.getAllAsync<{ week: string; value: number; n: number }>(
    `SELECT date(t.d, 'weekday 0', '-6 days') AS week, ${agg} AS value, COUNT(*) AS n
     FROM (${src.sql}) AS t WHERE t.d >= ? GROUP BY week ORDER BY week`,
    ...params,
  );
  const byWeek = new Map(rows.map((r) => [r.week, r]));

  const out: WeekValue[] = [];
  for (let i = 0; i < weeks; i++) {
    const week = addDays(first, 7 * i);
    const r = byWeek.get(week);
    // A week with no sessions is a real 0 for counts and pulse minutes, but "no data" for sleep/steps.
    if (!r && !isZeroFilled(metric)) continue;
    const value = r?.value ?? 0;
    out.push({ week, value, n: r?.n ?? 0, hit: value >= goal.target });
  }
  return out;
}

/** Weekly totals (activity days, minutes) vs daily averages (sleep, steps). */
const isSum = (m: GoalMetric) => m !== 'sleep' && m !== 'steps';
const isZeroFilled = (m: GoalMetric) => m === 'activity' || m === 'pulse';

export interface Suggestion {
  /** Average over the last 8 full weeks (minutes / steps / days per week) */
  baseline: number | null;
  target: number;
}

/** A realistic next step from the last 8 full weeks: a little better than what you've been doing. */
export async function suggestTarget(
  db: SQLiteDatabase, metric: GoalMetric, activityType?: string, birthYear?: number | null,
): Promise<Suggestion> {
  const thisMonday = mondayOf();
  const from = addDays(thisMonday, -56);
  const today = iso(new Date());
  const src = source(metric, today, birthYear);

  let baseline: number | null = null;
  if (metric === 'activity') {
    const r = await db.getFirstAsync<{ days: number }>(
      `SELECT COUNT(*) AS days FROM (${src.sql}) AS t WHERE t.d >= ? AND t.d < ?`,
      activityType ?? '', from, thisMonday,
    );
    baseline = (r?.days ?? 0) / 8;
  } else if (metric === 'pulse') {
    // Total over 8 weeks / 8 (weeks without sessions count as 0)
    const r = await db.getFirstAsync<{ total: number | null }>(
      `SELECT SUM(t.v) AS total FROM (${src.sql}) AS t WHERE t.d >= ? AND t.d < ?`,
      ...src.params, from, thisMonday,
    );
    baseline = (r?.total ?? 0) / 8;
  } else if (metric === 'vigorous' || metric === 'intensity') {
    // Average weekly total over the full weeks that have data.
    const r = await db.getFirstAsync<{ a: number | null; n: number }>(
      `SELECT AVG(ws) AS a, COUNT(*) AS n FROM (
         SELECT date(t.d, 'weekday 0', '-6 days') AS week, SUM(t.v) AS ws
         FROM (${src.sql}) AS t WHERE t.d >= ? AND t.d < ? GROUP BY week)`,
      from, thisMonday,
    );
    baseline = r && r.n > 0 ? r.a : null;
  } else {
    const r = await db.getFirstAsync<{ a: number | null; n: number }>(
      `SELECT AVG(t.v) AS a, COUNT(*) AS n FROM (${src.sql}) AS t WHERE t.d >= ? AND t.d < ?`,
      ...src.params, from, thisMonday,
    );
    baseline = r && r.n > 0 ? r.a : null;
  }

  const defaults: Record<GoalMetric, number> = { sleep: 7 * 60 + 30, steps: 8000, activity: 2, pulse: 60, vigorous: 30, intensity: 150 };
  if (baseline == null) return { baseline, target: defaults[metric] };

  switch (metric) {
    case 'sleep': // +10 min, rounded to 5 min
      return { baseline, target: Math.round((baseline + 10) / 5) * 5 };
    case 'steps': // +500, rounded to 250
      return { baseline, target: Math.round((baseline + 500) / 250) * 250 };
    case 'activity': // one more day than you usually manage, at most 7
      return { baseline, target: Math.min(7, Math.max(1, Math.floor(baseline + 1e-9) + 1)) };
    case 'pulse': // +15 min (rounded to 15), at least 45: e.g. two 25-minute sessions
      return { baseline, target: Math.max(45, Math.round((baseline + 15) / 15) * 15) };
    case 'vigorous': // +10 min (rounded to 5), and at least 30: e.g. two short hard sessions
      return { baseline, target: Math.max(30, Math.round((baseline + 10) / 5) * 5) };
    case 'intensity': // +20%, rounded to 10, at least 60
      return { baseline, target: Math.max(60, Math.round((baseline * 1.2) / 10) * 10) };
  }
}

export function formatGoalValue(metric: GoalMetric, v: number): string {
  if (metric === 'sleep') {
    const m = Math.round(v);
    return `${Math.floor(m / 60)}:${pad(m % 60)}`;
  }
  if (metric === 'steps') return Math.round(v).toLocaleString('en-US');
  if (metric === 'pulse' || metric === 'vigorous' || metric === 'intensity') return `${Math.round(v)} min`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function describeGoal(g: Pick<Goal, 'metric' | 'target' | 'activityType' | 'everyDays' | 'lengthDays'>): string {
  if (g.metric === 'habit') return describeHabit(g.everyDays ?? 1, g.lengthDays ?? 0);
  if (!g.metric || g.target == null) return '';
  switch (g.metric) {
    case 'sleep': return `${formatGoalValue('sleep', g.target)} asleep per night (weekly average)`;
    case 'steps': return `${formatGoalValue('steps', g.target)} steps per day (weekly average)`;
    case 'activity': return `${g.activityType} on ${g.target} ${g.target === 1 ? 'day' : 'days'} a week`;
    case 'pulse': return `${g.target} pulse-up minutes a week (any sport)`;
    case 'vigorous': return `${g.target} vigorous minutes a week (pulse up, any sport)`;
    case 'intensity': return `${g.target} intensity minutes a week (vigorous counts double)`;
  }
}
