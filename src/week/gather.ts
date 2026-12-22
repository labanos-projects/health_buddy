/** Collects last week's numbers for the weekly check-in (review.ts judges them). */
import type { SQLiteDatabase } from 'expo-sqlite';
import { getBirthYear, listCheckIns, listGoals, listSleep, listWeeklyReviews } from '../data/repo';
import type { Goal, WeeklyReview } from '../data/schema';
import { gameOf } from '../games/games';
import { addDays, habitProgress, isoDate } from '../goals/habit';
import { mondayOf, weekly, type WeekValue } from '../goals/progress';
import { goodThing, suggest, type Line, type Suggestion } from './review';

/** Sleep and steps need at least this many days in the week to be judged */
const MIN_DAYS = 4;
/** "Usual" needs at least this many weeks */
const MIN_WEEKS = 3;

export interface WeekReview {
  /** Monday and Sunday of the reviewed week */
  week: string;
  end: string;
  lines: Line[];
  good: string | null;
  suggestion: Suggestion;
  /** What was decided on this page, once it was */
  saved: WeeklyReview | null;
  /** What the user took on the week before, with how it went */
  last: { focus: string; line: Line | null } | null;
}

/** Monday of the last full week */
export const lastWeek = () => addDays(mondayOf(), -7);

export async function savedReview(db: SQLiteDatabase, week: string): Promise<WeeklyReview | null> {
  return (await listWeeklyReviews(db, 2)).find((r) => r.week === week) ?? null;
}

async function tracked(
  db: SQLiteDatabase, week: string, birthYear: number | null,
  g: { key: string; metric: 'sleep' | 'steps' | 'pulse' | 'activity'; label: string; target: number | null; activityType?: string | null; since?: string; changed?: string },
): Promise<Line | null> {
  // This week, last week and the 8 before that
  const values = await weekly(db, { metric: g.metric, target: g.target ?? 0, activityType: g.activityType ?? null }, 10, birthYear);
  const byWeek = new Map(values.map((v) => [v.week, v]));
  const at = (back: number): WeekValue | undefined => byWeek.get(addDays(week, -7 * back));
  const it = at(0);
  if (!it) return null;
  const earlier = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => at(i) ?? []);
  // Count goals have a 0 for every week, also those before the app had data: without anything at all there is no usual.
  const known = earlier.some((v) => v.value > 0) ? earlier : [];
  const enough = g.metric === 'pulse' || g.metric === 'activity' || it.n >= MIN_DAYS;
  const existed = !g.since || g.since <= week;
  return {
    key: g.key, metric: g.metric, label: g.label, value: it.value, target: g.target, activityType: g.activityType, days: it.n,
    usual: known.length >= MIN_WEEKS ? known.reduce((t, v) => t + v.value, 0) / known.length : null,
    before: at(1)?.value ?? null,
    hit: g.target != null && enough && existed ? it.hit : null,
    // Only weeks with the goal as it is now, so a goal that was just changed isn't judged on the weeks before.
    recent: [3, 2, 1, 0].flatMap((i) => (!g.changed || g.changed <= addDays(week, -7 * i) ? at(i)?.value ?? [] : [])),
  };
}

async function habitLine(db: SQLiteDatabase, g: Goal, week: string, end: string): Promise<Line | null> {
  const p = habitProgress(g, await listCheckIns(db, g.id));
  const kept = (from: string, to: string) => {
    const rounds = p.blocks.filter((b) => b.end >= from && b.end <= to);
    return rounds.length ? { kept: rounds.filter((b) => b.status === 'hit').length, of: rounds.length } : null;
  };
  const it = kept(week, end);
  if (!it) return null;
  return {
    key: g.id, metric: 'habit', label: g.title, value: it.kept, target: it.of, usual: null,
    before: kept(addDays(week, -7), addDays(week, -1))?.kept ?? null,
    hit: it.kept === it.of, days: it.of, recent: [], isGame: gameOf(g) != null,
    over: g.status !== 'active' || p.endDate <= end,
  };
}

/** Average time of falling asleep, in minutes after midnight; around midnight it goes past 1440 rather than wrapping. */
async function fellAsleep(db: SQLiteDatabase, week: string, end: string): Promise<number | null> {
  const nights = (await listSleep(db, 30)).filter((n) => n.date >= week && n.date <= end);
  if (nights.length < MIN_DAYS) return null;
  const mins = nights.map((n) => { const d = new Date(n.startAt); const m = d.getHours() * 60 + d.getMinutes(); return m < 12 * 60 ? m + 1440 : m; });
  return mins.reduce((a, b) => a + b, 0) / mins.length;
}

export async function reviewWeek(db: SQLiteDatabase): Promise<WeekReview> {
  const week = lastWeek();
  const end = addDays(week, 6);
  const birthYear = await getBirthYear(db);
  const goals = (await listGoals(db)).filter((g) => g.status !== 'dropped');

  const lines: Line[] = [];
  const add = (l: Line | null) => { if (l) lines.push(l); };
  for (const g of goals) {
    if (g.metric === 'habit') { add(await habitLine(db, g, week, end)); continue; }
    if (g.status !== 'active' || g.target == null) continue;
    if (g.metric !== 'sleep' && g.metric !== 'steps' && g.metric !== 'pulse' && g.metric !== 'activity') continue;
    const label = { sleep: 'Sleep', steps: 'Steps', pulse: 'Pulse up', activity: `${g.activityType ?? 'Activity'}` }[g.metric];
    add(await tracked(db, week, birthYear, {
      key: g.id, metric: g.metric, label: label.charAt(0).toUpperCase() + label.slice(1), target: g.target,
      activityType: g.activityType, since: isoDate(new Date(g.createdAt)), changed: isoDate(new Date(g.updatedAt)),
    }));
  }
  // The basics also without a goal, just to see.
  for (const metric of ['sleep', 'steps', 'pulse'] as const) {
    if (lines.some((l) => l.metric === metric) || (metric === 'pulse' && !birthYear)) continue;
    const l = await tracked(db, week, birthYear, { key: metric, metric, label: { sleep: 'Sleep', steps: 'Steps', pulse: 'Pulse up' }[metric], target: null });
    if (l && (l.value > 0 || l.usual)) lines.push(l);
  }
  const order = ['sleep', 'steps', 'pulse', 'activity', 'habit'];
  lines.sort((a, b) => order.indexOf(a.metric) - order.indexOf(b.metric));

  const active = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(DISTINCT date) AS n FROM activities WHERE date BETWEEN ? AND ?', week, end,
  );
  const previous = await savedReview(db, addDays(week, -7));
  return {
    week, end, lines,
    good: goodThing(lines, active?.n ?? 0),
    suggestion: suggest(lines, await fellAsleep(db, week, end)),
    saved: await savedReview(db, week),
    last: previous?.accepted && previous.focusKey !== 'none'
      ? { focus: previous.focus, line: lines.find((l) => l.key === previous.focusKey) ?? null } : null,
  };
}
