/**
 * Workouts: timed ("30 s work, 10 s rest") or in sets ("10 x 3", you tap when a set is done).
 * Both become one flat list of steps, so there is one player for both.
 * Pure types and functions, no database or UI.
 */
import type { CustomExercise, Workout, WorkoutItem } from '../data/schema';

export type { Workout, WorkoutItem, WorkoutMode } from '../data/schema';

export type Exercise = Pick<CustomExercise, 'slug' | 'name' | 'description' | 'category' | 'muscles'> & {
  /** Held rather than repeated: counted in seconds in a sets workout */
  hold?: boolean;
  /** Done on both sides: "switch sides" halfway */
  sides?: boolean;
};

export const READY_SEC = 5;

export interface Step {
  kind: 'ready' | 'work' | 'rest';
  /** The exercise shown; during ready and rest that's the next one */
  exercise: string;
  /** Countdown, or null for a set of repetitions: the player waits for "Set done" */
  seconds: number | null;
  /** Position in the workout, 0-based */
  item: number;
  /** Sets workouts: which set, how many, and repetitions (null when timed) */
  set: number;
  sets: number;
  reps: number | null;
}

export function toSteps(w: Pick<Workout, 'mode' | 'workSec' | 'restSec' | 'items'>): Step[] {
  const work: Step[] = w.items.flatMap((it, item) => {
    const sets = w.mode === 'sets' ? Math.max(1, it.sets ?? 3) : 1;
    const inReps = w.mode === 'sets' && it.unit !== 'sec';
    return Array.from({ length: sets }, (_, i): Step => ({
      kind: 'work', exercise: it.exercise, item, set: i + 1, sets,
      seconds: inReps ? null : w.mode === 'sets' ? it.reps ?? 30 : w.workSec,
      reps: inReps ? it.reps ?? 10 : null,
    }));
  });
  return work.flatMap((step, i): Step[] => [
    ...(i === 0 ? [{ ...step, kind: 'ready' as const, seconds: READY_SEC }]
      : w.restSec > 0 ? [{ ...step, kind: 'rest' as const, seconds: w.restSec }] : []),
    step,
  ]);
}

/** Rough length: a repetition is counted as 3 seconds. */
export const totalMinutes = (w: Pick<Workout, 'mode' | 'workSec' | 'restSec' | 'items'>) =>
  Math.max(1, Math.round(toSteps(w).reduce((t, x) => t + (x.seconds ?? (x.reps ?? 0) * 3), 0) / 60));

export const amountLabel = (it: WorkoutItem) => `${it.sets ?? 3} × ${it.reps ?? 10}${it.unit === 'sec' ? ' s' : ''}`;

export function describe(w: Workout): string {
  const n = w.items.length;
  const what = `${n} ${n === 1 ? 'exercise' : 'exercises'}`;
  return `${what} · ${w.mode === 'timed' ? `${w.workSec} s on, ${w.restSec} s off` : `${w.restSec} s rest`} · about ${totalMinutes(w)} min`;
}

/** The activity type a finished workout is logged as: the same names the Apple Health and Garmin imports use. */
export const activityType = (w: Pick<Workout, 'category'>) => (w.category === 'yoga' ? 'yoga' : 'gym');

/** An item as it should look in this kind of workout, keeping what was already set. */
export function fitItem(it: WorkoutItem, mode: Workout['mode'], ex: Exercise | undefined): WorkoutItem {
  if (mode === 'timed') return { exercise: it.exercise };
  const unit = it.unit ?? (ex?.hold ? 'sec' : 'reps');
  return { exercise: it.exercise, sets: it.sets ?? 3, reps: it.reps ?? (unit === 'sec' ? 30 : 10), unit };
}
