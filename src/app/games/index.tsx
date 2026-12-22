import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Ionicons from '@expo/vector-icons/Ionicons';
import { listCheckIns, listGoals, listPlays } from '../../data/repo';
import type { GamePlay, Goal } from '../../data/schema';
import { addSudokuGoal, isGameGoal, SUDOKU } from '../../games/plays';
import { SUDOKU_LEVELS } from '../../games/sudoku';
import { habitProgress, isoDate, type HabitProgress } from '../../goals/habit';
import { ensurePermission, rescheduleReminders } from '../../notifications/reminders';
import { HabitCheckIn } from '../../components/HabitCheckIn';
import { clock } from '../../ui/format';
import { colors, s } from '../../ui/theme';

export default function GamesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [plays, setPlays] = useState<GamePlay[]>([]);
  const [running, setRunning] = useState<{ goal: Goal; progress: HabitProgress } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setPlays(await listPlays(db, SUDOKU));
    const goal = (await listGoals(db)).find((g) => g.status === 'active' && isGameGoal(g));
    const progress = goal ? habitProgress(goal, await listCheckIns(db, goal.id)) : null;
    setRunning(goal && progress && isoDate(new Date()) <= progress.endDate ? { goal, progress } : null);
    setLoaded(true);
  }, [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function makeDaily() {
    setAdding(true);
    try {
      await addSudokuGoal(db, { everyDays: 1, lengthDays: 30 });
      await load();
      await ensurePermission();
      await rescheduleReminders(db);
    } finally {
      setAdding(false);
    }
  }

  const p = running?.progress;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={[s.card, { gap: 0 }]}>
        <Text style={s.h2}>Sudoku</Text>
        <Text style={[s.muted, { marginBottom: 4 }]}>Every puzzle can be solved by logic, never by guessing.</Text>
        {SUDOKU_LEVELS.map(({ key, label }, i) => {
          const mine = plays.filter((x) => x.level === key);
          const open = mine.find((x) => !x.completedAt);
          const solved = mine.filter((x) => x.completedAt);
          const clean = solved.filter((x) => !x.hints); // best time only counts without hints
          const best = clean.length ? Math.min(...clean.map((x) => x.seconds)) : null;
          const sub = [
            open && open.seconds >= 1 ? `Continue at ${clock(open.seconds)}` : null,
            solved.length ? `${solved.length} solved${best != null ? `, best ${clock(best)}` : ''}` : null,
          ].filter(Boolean).join(' · ');
          return (
            <Pressable key={key} accessibilityRole="button"
              onPress={() => router.push({ pathname: '/games/sudoku', params: { level: key } })}
              style={({ pressed }) => [
                s.row, { paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderColor: colors.border }, pressed && { opacity: 0.6 },
              ]}>
              <View style={{ flex: 1 }}>
                <Text style={[s.text, { fontWeight: '600' }]}>{label}</Text>
                {sub ? <Text style={s.muted}>{sub}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          );
        })}
      </View>

      {loaded && (running && p ? (
        <View style={s.card}>
          <Text style={s.h2}>Your goal</Text>
          <Text style={s.text}>
            {running.goal.title}
            <Text style={s.muted}>  day {Math.max(1, p.day)} of {p.totalDays}{p.streak > 1 ? ` · ${p.streak} in a row` : ''}</Text>
          </Text>
          <HabitCheckIn goal={running.goal} progress={p} onChanged={load} />
        </View>
      ) : (
        <View style={s.card}>
          <Text style={s.h2}>Make it a daily goal</Text>
          <Text style={s.text}>One Sudoku a day for 30 days. Solving a puzzle checks the day off.</Text>
          <Pressable style={[s.button, adding && { opacity: 0.6 }]} disabled={adding} onPress={makeDaily}>
            <Text style={s.buttonText}>Start today</Text>
          </Pressable>
          <Text style={s.muted}>For another rhythm or length, add a Brain game goal under Goals.</Text>
        </View>
      ))}
    </ScrollView>
  );
}
