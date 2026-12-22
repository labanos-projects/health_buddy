import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Ionicons from '@expo/vector-icons/Ionicons';
import { listWorkouts } from '../../data/repo';
import { DRAFT, emptyWorkout, setDraft } from '../../workouts/draft';
import { BUILT_IN } from '../../workouts/library';
import { describe, type Workout } from '../../workouts/model';
import { preloadPictures } from '../../workouts/pictures';
import { colors, s } from '../../ui/theme';

function List({ title, note, workouts }: { title: string; note?: string; workouts: Workout[] }) {
  const router = useRouter();
  if (!workouts.length) return null;
  return (
    <View style={[s.card, { gap: 0 }]}>
      <Text style={s.h2}>{title}</Text>
      {note ? <Text style={s.muted}>{note}</Text> : null}
      {workouts.map((w, i) => (
        <Pressable key={w.id} accessibilityRole="button"
          onPress={() => router.push({ pathname: '/exercise/workout', params: { id: w.id } })}
          style={({ pressed }) => [
            s.row, { paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.border }, pressed && { opacity: 0.6 },
          ]}>
          <View style={{ flex: 1 }}>
            <Text style={[s.text, { fontWeight: '600' }]}>{w.name}</Text>
            <Text style={s.muted}>{describe(w)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      ))}
    </View>
  );
}

export default function ExerciseScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [mine, setMine] = useState<Workout[]>([]);
  useFocusEffect(useCallback(() => { listWorkouts(db).then(setMine); preloadPictures(); }, [db]));

  function blank() {
    setDraft(emptyWorkout('sets'));
    router.push({ pathname: '/exercise/workout', params: { id: DRAFT, edit: '1' } });
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Pressable style={s.button} onPress={() => router.push('/exercise/compose')}>
        <Text style={s.buttonText}>Make me a workout</Text>
      </Pressable>
      <List title="My workouts" workouts={mine} />
      <List title="On the clock" note="It counts down and tells you what's next." workouts={BUILT_IN.filter((w) => w.mode === 'timed')} />
      <List title="Sets and reps" note="Take the time you need, tap when a set is done." workouts={BUILT_IN.filter((w) => w.mode === 'sets')} />
      <Pressable style={s.buttonOutline} onPress={blank}><Text style={s.buttonOutlineText}>Build one yourself</Text></Pressable>
    </ScrollView>
  );
}
