/**
 * Saved games and the goals they count towards.
 *
 * A game goal is a habit goal (`metric: 'habit'`) with the game's key in `activityType`. Solving a puzzle answers
 * "yes" for that day, so it gets the same streaks, reminders and "extend" as other habits.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { addGoal, listGoals, listPlays, setCheckIn, upsertPlay } from '../data/repo';
import type { GamePlay, Goal } from '../data/schema';
import { addDays, habitEndDate, isoDate, roundLength } from '../goals/habit';
import { newSudoku, SUDOKU_LEVELS, type SudokuLevel, type SudokuState } from './sudoku';

export const SUDOKU = 'sudoku';

export const isGameGoal = (g: Pick<Goal, 'metric' | 'activityType'>) => g.metric === 'habit' && g.activityType === SUDOKU;

export type SudokuPlay = GamePlay & { state: SudokuState };

const isLevel = (l: string | undefined): l is SudokuLevel => SUDOKU_LEVELS.some((x) => x.key === l);

/** The unfinished puzzle at this level, or a new one. Without a level: the latest unfinished one, else the level last played. */
export async function openSudoku(db: SQLiteDatabase, wanted?: string): Promise<SudokuPlay> {
  const plays = (await listPlays(db, SUDOKU)) as SudokuPlay[]; // newest first
  const open = plays.find((p) => !p.completedAt && (!isLevel(wanted) || p.level === wanted));
  if (open) return open;
  const last = plays[0]?.level;
  return startSudoku(db, isLevel(wanted) ? wanted : isLevel(last) ? last : 'easy');
}

export async function startSudoku(db: SQLiteDatabase, level: SudokuLevel): Promise<SudokuPlay> {
  const ts = new Date().toISOString();
  const play: SudokuPlay = {
    id: randomUUID(), createdAt: ts, updatedAt: ts, source: 'manual',
    game: SUDOKU, level, state: newSudoku(level), seconds: 0, hints: 0, completedAt: null, date: null,
  };
  await upsertPlay(db, play);
  return play;
}

/** Saves a solved puzzle and ticks off today for the running goals of this game. */
export async function completePlay(db: SQLiteDatabase, play: GamePlay): Promise<void> {
  const now = new Date();
  const date = isoDate(now);
  await upsertPlay(db, { ...play, completedAt: now.toISOString(), date, updatedAt: now.toISOString() });
  for (const g of await listGoals(db)) {
    if (g.status === 'active' && isGameGoal(g) && g.activityType === play.game) await tick(db, g, date);
  }
}

async function tick(db: SQLiteDatabase, g: Goal, date: string) {
  const start = g.startDate ?? date;
  if (date >= start && date <= habitEndDate(start, g.lengthDays ?? 1)) await setCheckIn(db, g.id, date, true);
}

export async function addSudokuGoal(
  db: SQLiteDatabase, o: { everyDays: number; lengthDays: number; startTomorrow?: boolean; why?: string },
): Promise<Goal> {
  const today = isoDate(new Date());
  const startDate = addDays(today, o.startTomorrow ? 1 : 0);
  const lengthDays = roundLength(o.lengthDays, o.everyDays);
  const goal = await addGoal(db, {
    title: 'Play Sudoku', why: o.why, metric: 'habit', activityType: SUDOKU,
    everyDays: o.everyDays, lengthDays, startDate, targetDate: habitEndDate(startDate, lengthDays),
  });
  // A puzzle solved earlier today counts.
  if ((await listPlays(db, SUDOKU)).some((p) => p.completedAt && p.date === today)) await tick(db, goal, today);
  return goal;
}
