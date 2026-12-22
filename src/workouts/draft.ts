/**
 * The workout on its way from one screen to the next: just composed and not saved, or edited and about to be played.
 * Kept in memory only.
 */
import type { Workout, WorkoutMode } from './model';

export const DRAFT = 'draft';

let draft: Workout | null = null;
export const getDraft = () => draft;
export const setDraft = (w: Workout | null) => { draft = w; };

export function emptyWorkout(mode: WorkoutMode): Workout {
  return {
    id: DRAFT, createdAt: '', updatedAt: '', source: 'manual', name: 'My workout', description: null,
    category: 'strength', mode, workSec: 30, restSec: mode === 'sets' ? 60 : 10, items: [],
  };
}
