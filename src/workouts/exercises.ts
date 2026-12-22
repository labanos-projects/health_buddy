/** Built-in and composed exercises together, by slug. */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { listCustomExercises } from '../data/repo';
import { EXERCISES } from './library';
import type { Exercise } from './model';

export type ExerciseMap = Map<string, Exercise>;

export async function allExercises(db: SQLiteDatabase): Promise<ExerciseMap> {
  const map: ExerciseMap = new Map();
  for (const e of await listCustomExercises(db)) map.set(e.slug, { ...e, hold: e.category === 'yoga' });
  for (const e of EXERCISES) map.set(e.slug, e); // built-in ones win
  return map;
}

export function useExercises(): ExerciseMap | null {
  const db = useSQLiteContext();
  const [map, setMap] = useState<ExerciseMap | null>(null);
  useFocusEffect(useCallback(() => { allExercises(db).then(setMap); }, [db]));
  return map;
}
