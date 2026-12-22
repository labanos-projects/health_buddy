/**
 * "Make me a workout": sends the user's own words to our server, which passes them to Google's Gemini and stores
 * nothing. Only used after the user has said yes to that (see the compose screen). Nothing else is sent.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { upsertExercise } from '../data/repo';
import { DRAFT } from './draft';
import { allExercises } from './exercises';
import { fitItem, type Workout, type WorkoutItem, type WorkoutMode } from './model';
import { SERVER } from './server';

interface Reply {
  name?: string;
  description?: string;
  category?: string;
  workDuration?: number;
  restDuration?: number;
  exercises?: string[];
  items?: { id: string; sets: number; reps: number; unit?: 'reps' | 'sec' }[];
  newExercises?: { id: string; name: string; description: string; category: string; muscles: string[] }[];
}

const TIMEOUT_MS = 100_000;

async function post(path: string, body: object, signal?: AbortSignal) {
  return fetch(`${SERVER}/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  });
}

export async function composeWorkout(db: SQLiteDatabase, prompt: string, mode: WorkoutMode): Promise<Workout> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  let r: Reply;
  try {
    const res = await post('compose-workout.php', { prompt, mode }, stop.signal);
    if (res.status === 429) throw new Error('That was the last one for today. Try again tomorrow.');
    if (!res.ok) throw new Error('The workout maker did not answer properly. Try again in a little while.');
    r = await res.json();
  } catch (e) {
    if (stop.signal.aborted) throw new Error('That took too long. Try again.');
    if (e instanceof TypeError) throw new Error('No connection. You need internet for this; saved workouts work without.');
    throw e;
  } finally {
    clearTimeout(timer);
  }

  const known = await allExercises(db);
  const ts = new Date().toISOString();
  for (const n of r.newExercises ?? []) {
    if (!n.id || known.has(n.id)) continue;
    await upsertExercise(db, {
      id: randomUUID(), createdAt: ts, updatedAt: ts, source: 'manual', slug: n.id, name: n.name || n.id,
      description: n.description ?? '', category: n.category ?? 'strength', muscles: n.muscles ?? [],
    });
    // Ask for a picture in the background; it shows up when it's ready.
    post('auto-illustrate.php', { exercise_id: n.id, name: n.name, description: n.description, category: n.category, muscles: n.muscles })
      .catch(() => {});
  }

  const exercises = await allExercises(db);
  const raw: WorkoutItem[] = mode === 'sets'
    ? (r.items ?? []).map((x) => ({ exercise: x.id, sets: x.sets, reps: x.reps, unit: x.unit }))
    : (r.exercises ?? []).map((exercise) => ({ exercise }));
  const items = raw.filter((x) => exercises.has(x.exercise)).map((x) => fitItem(x, mode, exercises.get(x.exercise)));
  if (!items.length) throw new Error('That didn\'t turn into a workout. Try describing it another way.');

  return {
    id: DRAFT, createdAt: ts, updatedAt: ts, source: 'manual', name: r.name || 'My workout', description: r.description || null,
    category: r.category || 'strength', mode, workSec: r.workDuration ?? 30, restSec: r.restDuration ?? (mode === 'sets' ? 60 : 10), items,
  };
}
