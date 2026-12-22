/**
 * Quick Look: speed-of-processing training. A split-second flash shows a moon in the middle and a star near the edge;
 * the player then says which way the moon faced and where the star was. Both must be right.
 *
 * Same principle as the speed training in the ACTIVE trial (divided attention, ever shorter display times, busier
 * scenes once that gets easy), but our own version: it has not been tested in a trial, and it is not a medical test.
 *
 * - Flash time adapts per answer: three right in a row makes it shorter, one wrong makes it longer. That settles where
 *   the player gets about 80% right, so it always stays a challenge.
 * - Three scenes: star alone, star among planets, crowded sky. The next one opens when the flash gets short enough.
 * - A session is SESSION_SECONDS of play and can be paused at any point.
 * Pure functions, no database or UI.
 */
export const SCENES = [
  { key: 'clear', label: 'Clear sky' },
  { key: 'busy', label: 'Busy sky' },
  { key: 'crowded', label: 'Crowded sky' },
] as const;
export const sceneLabel = (key: string) => SCENES.find((x) => x.key === key)?.label ?? key;

export const SESSION_SECONDS = 600;
/** Time to rest the eyes every so often */
export const BREAK_SECONDS = 150;
/** One trial counts for at most this long, so a phone left on the table doesn't finish the session */
export const MAX_TRIAL_SECONDS = 8;
export const DIRECTIONS = 8;

const MIN_MS = 33; // two frames at 60 Hz
const MAX_MS = 1500;
const FIRST_MS = 500;
const RIGHT_TO_SPEED_UP = 3;
const SHORTER = 0.8;
const LONGER = 1.25;
/** A session ending at or below this opens the next scene */
const NEXT_SCENE_MS = 120;
const BACK_SCENE_MS = 900;
/** The result is the typical flash time over the last trials */
const RESULT_TRIALS = 30;

export interface QuickLookState {
  /** Index in SCENES */
  scene: number;
  /** Flash time for the next trial, milliseconds */
  showMs: number;
  /** Right answers in a row since the last change */
  streak: number;
  trials: number;
  right: number;
  /** Flash times of the last trials */
  recent: number[];
  /** Set when the session is finished: typical flash time at the end */
  resultMs: number | null;
}

export interface Trial {
  /** Which way the moon in the middle faces */
  moon: 'left' | 'right';
  /** Where the star is: 0 = top, clockwise */
  star: number;
}

const clamp = (ms: number) => Math.min(MAX_MS, Math.max(MIN_MS, ms));

export function newSession(last: QuickLookState | null): QuickLookState {
  const fresh = { streak: 0, trials: 0, right: 0, recent: [], resultMs: null };
  if (!last || last.resultMs == null) return { scene: last?.scene ?? 0, showMs: last?.showMs ?? FIRST_MS, ...fresh };
  if (last.resultMs <= NEXT_SCENE_MS && last.scene < SCENES.length - 1) return { scene: last.scene + 1, showMs: FIRST_MS, ...fresh };
  if (last.resultMs >= BACK_SCENE_MS && last.scene > 0) return { scene: last.scene - 1, showMs: FIRST_MS, ...fresh };
  // Start a little easier than last time ended, as a warm-up.
  return { scene: last.scene, showMs: clamp(last.resultMs * 1.5), ...fresh };
}

export const newTrial = (): Trial => ({
  moon: Math.random() < 0.5 ? 'left' : 'right',
  star: Math.floor(Math.random() * DIRECTIONS),
});

export function answered(st: QuickLookState, ok: boolean): QuickLookState {
  const recent = [...st.recent, Math.round(st.showMs)].slice(-RESULT_TRIALS);
  const next = { ...st, recent, trials: st.trials + 1, right: st.right + (ok ? 1 : 0) };
  if (!ok) return { ...next, streak: 0, showMs: clamp(st.showMs * LONGER) };
  if (st.streak + 1 < RIGHT_TO_SPEED_UP) return { ...next, streak: st.streak + 1 };
  return { ...next, streak: 0, showMs: clamp(st.showMs * SHORTER) };
}

/** Geometric mean, so one slow stretch doesn't dominate. */
export function finished(st: QuickLookState): QuickLookState {
  const logs = st.recent.map(Math.log);
  const mean = logs.length ? Math.exp(logs.reduce((a, b) => a + b, 0) / logs.length) : st.showMs;
  return { ...st, resultMs: Math.round(mean) };
}
