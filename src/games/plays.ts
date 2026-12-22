/**
 * Saved games and the goals they count towards.
 *
 * A game goal is a habit goal (`metric: 'habit'`) with the game's key in `activityType`. Finishing a game answers
 * "yes" for that day, so it gets the same streaks, reminders and "extend" as other habits.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { addGoal, listCheckIns, listGoals, listPlays, setCheckIn, upsertPlay } from '../data/repo';
import type { GamePlay, Goal } from '../data/schema';
import { gameInfo, gameOf, QUICK_LOOK, SUDOKU } from './games';
import { newSession, SCENES, type QuickLookState } from './quickLook';
import { addDays, habitEndDate, habitProgress, isoDate, roundLength, type HabitProgress } from '../goals/habit';
import { newSudoku, SUDOKU_LEVELS, type SudokuLevel, type SudokuState } from './sudoku';

export type SudokuPlay = GamePlay & { state: SudokuState };
export type QuickLookPlay = GamePlay & { state: QuickLookState };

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

/** The unfinished session, or a new one that carries on from the last result. */
export async function openQuickLook(db: SQLiteDatabase): Promise<QuickLookPlay> {
  const plays = (await listPlays(db, QUICK_LOOK)) as QuickLookPlay[]; // newest first
  if (plays[0] && !plays[0].completedAt) return plays[0];
  const ts = new Date().toISOString();
  const state = newSession(plays[0]?.state ?? null);
  const play: QuickLookPlay = {
    id: randomUUID(), createdAt: ts, updatedAt: ts, source: 'manual',
    game: QUICK_LOOK, level: SCENES[state.scene].key, state, seconds: 0, hints: 0, completedAt: null, date: null,
  };
  await upsertPlay(db, play);
  return play;
}

/** Saves a finished game and ticks off today for the running goals of this game. */
export async function completePlay(db: SQLiteDatabase, play: GamePlay): Promise<void> {
  const now = new Date();
  const date = isoDate(now);
  await upsertPlay(db, { ...play, completedAt: now.toISOString(), date, updatedAt: now.toISOString() });
  for (const g of await listGoals(db)) {
    if (g.status === 'active' && gameOf(g)?.key === play.game) await tick(db, g, date);
  }
}

async function tick(db: SQLiteDatabase, g: Goal, date: string) {
  const start = g.startDate ?? date;
  if (date >= start && date <= habitEndDate(start, g.lengthDays ?? 1)) await setCheckIn(db, g.id, date, true);
}

/** The running goal for a game, with where it stands. */
export async function runningGoal(db: SQLiteDatabase, game: string): Promise<{ goal: Goal; progress: HabitProgress } | null> {
  const today = isoDate(new Date());
  for (const goal of await listGoals(db)) {
    if (goal.status !== 'active' || gameOf(goal)?.key !== game) continue;
    const progress = habitProgress(goal, await listCheckIns(db, goal.id));
    if (today <= progress.endDate) return { goal, progress };
  }
  return null;
}

/** For the "finished" card: does today count for a goal, and how long is the streak? */
export async function goalMessage(db: SQLiteDatabase, game: string): Promise<string | null> {
  const p = (await runningGoal(db, game))?.progress;
  if (p?.current?.status !== 'hit') return null;
  return `Counts for your goal ✓${p.streak > 1 ? ` ${p.streak} in a row.` : ''}`;
}

export async function addGameGoal(
  db: SQLiteDatabase, game: string, o: { everyDays: number; lengthDays: number; startTomorrow?: boolean; why?: string },
): Promise<Goal> {
  const today = isoDate(new Date());
  const startDate = addDays(today, o.startTomorrow ? 1 : 0);
  const lengthDays = roundLength(o.lengthDays, o.everyDays);
  const goal = await addGoal(db, {
    title: gameInfo(game)?.goalTitle ?? game, why: o.why, metric: 'habit', activityType: game,
    everyDays: o.everyDays, lengthDays, startDate, targetDate: habitEndDate(startDate, lengthDays),
  });
  // A game finished earlier today counts.
  if ((await listPlays(db, game)).some((p) => p.completedAt && p.date === today)) await tick(db, goal, today);
  return goal;
}
