/** The brain games in the app. Keys are stored in `game_plays.game` and in a game goal's `activityType`. */
import type { Goal } from '../data/schema';

export const SUDOKU = 'sudoku';
export const QUICK_LOOK = 'quick_look';

export interface GameInfo {
  key: string;
  title: string;
  goalTitle: string;
  route: '/games/sudoku' | '/games/quick-look';
  /** What counts as done, shown next to the Play button */
  counts: string;
  done: string;
  about: string;
  /** Suggested length of a daily goal */
  goalDays: number;
}

export const GAMES: GameInfo[] = [
  {
    key: SUDOKU, title: 'Sudoku', goalTitle: 'Play Sudoku', route: '/games/sudoku', goalDays: 30,
    counts: 'Solve one and it counts', done: 'Solved ✓',
    about: 'Solving a puzzle checks the day off by itself.',
  },
  {
    key: QUICK_LOOK, title: 'Quick Look', goalTitle: 'Play Quick Look', route: '/games/quick-look', goalDays: 42,
    counts: '10 minutes and it counts', done: 'Done ✓',
    about: 'Speed training, 10 minutes at a time. A finished session checks the day off by itself. ' +
      'Six weeks is a good first run, with a short refresher a year later.',
  },
];

export const gameInfo = (key: string | null | undefined) => GAMES.find((g) => g.key === key) ?? null;

/** The game a goal is about, or null for every other kind of goal. */
export const gameOf = (g: Pick<Goal, 'metric' | 'activityType'>) => (g.metric === 'habit' ? gameInfo(g.activityType) : null);
