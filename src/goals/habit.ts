/**
 * Habit / challenge goals: "No sugar every day for 30 days", "Back stretches every 2 days for 6 weeks".
 *
 * The challenge runs from `startDate` for `lengthDays` days and is split into blocks of `everyDays` days
 * (1 = daily). A block is:
 * - hit:    at least one "yes" in it
 * - missed: over without a "yes", or every day in it answered "no" (so a daily "no" counts at once)
 * - open:   today is in it and it isn't decided yet
 * - future: hasn't started
 * Pure functions, no database: easy to test and to reuse for MCP later.
 */
import type { CheckIn, Goal } from '../data/schema';

export type BlockStatus = 'hit' | 'missed' | 'open' | 'future';

export interface Block {
  start: string;
  end: string;
  status: BlockStatus;
}

export interface HabitProgress {
  blocks: Block[];
  startDate: string;
  endDate: string;
  /** Day number in the challenge (1-based), clamped to the length */
  day: number;
  totalDays: number;
  hits: number;
  missed: number;
  /** Kept blocks in a row, up to the latest decided block (an open block doesn't break it) */
  streak: number;
  /** The block today is in, if the challenge is running */
  current: Block | null;
  /** Answers by date */
  answers: Map<string, boolean>;
  /** Over: the end date has passed, or the last block is decided */
  finished: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function addDays(dateIso: string, n: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + n));
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Lengths are whole blocks, so the last block isn't cut short. */
export const roundLength = (lengthDays: number, everyDays: number) =>
  Math.max(everyDays, Math.ceil(lengthDays / everyDays) * everyDays);

export const habitEndDate = (startDate: string, lengthDays: number) => addDays(startDate, lengthDays - 1);

export function habitProgress(
  goal: Pick<Goal, 'everyDays' | 'lengthDays' | 'startDate'>,
  checkIns: Pick<CheckIn, 'date' | 'done'>[],
  today = isoDate(new Date()),
): HabitProgress {
  const every = Math.max(1, goal.everyDays ?? 1);
  const length = Math.max(1, goal.lengthDays ?? 1);
  const start = goal.startDate ?? today;
  const end = habitEndDate(start, length);
  const answers = new Map(checkIns.map((c) => [c.date, c.done]));

  const blocks: Block[] = [];
  for (let i = 0; i * every < length; i++) {
    const bStart = addDays(start, i * every);
    const bEndRaw = addDays(bStart, every - 1);
    const bEnd = bEndRaw > end ? end : bEndRaw;
    const days = daysBetween(bStart, bEnd) + 1;
    let yes = false;
    let no = 0;
    for (let d = 0; d < days; d++) {
      const a = answers.get(addDays(bStart, d));
      if (a === true) yes = true;
      else if (a === false) no++;
    }
    let status: BlockStatus;
    if (yes) status = 'hit';
    else if (bEnd < today || no === days) status = 'missed';
    else if (bStart > today) status = 'future';
    else status = 'open';
    blocks.push({ start: bStart, end: bEnd, status });
  }

  let streak = 0;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b.status === 'future' || b.status === 'open') continue;
    if (b.status !== 'hit') break;
    streak++;
  }

  const current = today >= start && today <= end ? blocks.find((b) => b.start <= today && today <= b.end) ?? null : null;
  const last = blocks[blocks.length - 1];
  return {
    blocks,
    startDate: start,
    endDate: end,
    day: Math.min(length, Math.max(0, daysBetween(start, today) + 1)),
    totalDays: length,
    hits: blocks.filter((b) => b.status === 'hit').length,
    missed: blocks.filter((b) => b.status === 'missed').length,
    streak,
    current,
    answers,
    finished: today > end || (last != null && (last.status === 'hit' || last.status === 'missed')),
  };
}

export function everyLabel(everyDays: number): string {
  if (everyDays === 1) return 'every day';
  if (everyDays === 7) return 'once a week';
  return `every ${everyDays} days`;
}

export function lengthLabel(lengthDays: number): string {
  if (lengthDays % 7 === 0 && lengthDays >= 14) return `${lengthDays / 7} weeks`;
  return `${lengthDays} ${lengthDays === 1 ? 'day' : 'days'}`;
}

export function describeHabit(everyDays: number, lengthDays: number): string {
  return `${everyLabel(everyDays)} for ${lengthLabel(lengthDays)}`;
}

/** "day" for daily habits, otherwise "time" (2 of 21 times). */
export const unitLabel = (everyDays: number, n: number) =>
  everyDays === 1 ? (n === 1 ? 'day' : 'days') : n === 1 ? 'time' : 'times';
