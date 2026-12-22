import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Ionicons from '@expo/vector-icons/Ionicons';
import { listPlays } from '../../data/repo';
import type { GamePlay, Goal } from '../../data/schema';
import { gameInfo, QUICK_LOOK, SUDOKU, type GameInfo } from '../../games/games';
import { addGameGoal, runningGoal, type QuickLookPlay } from '../../games/plays';
import { sceneLabel, SESSION_SECONDS } from '../../games/quickLook';
import { SUDOKU_LEVELS } from '../../games/sudoku';
import type { HabitProgress } from '../../goals/habit';
import { ensurePermission, rescheduleReminders } from '../../notifications/reminders';
import { HabitCheckIn } from '../../components/HabitCheckIn';
import { clock } from '../../ui/format';
import { colors, s } from '../../ui/theme';

function Row({ title, sub, href }: { title: string; sub?: string | null; href: Href }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(href)}
      style={({ pressed }) => [
        s.row, { paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.border }, pressed && { opacity: 0.6 },
      ]}>
      <View style={{ flex: 1 }}>
        <Text style={[s.text, { fontWeight: '600' }]}>{title}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

/** The running goal for a game, or a one-tap way to make one. */
function GoalLine({ game }: { game: GameInfo }) {
  const db = useSQLiteContext();
  const [running, setRunning] = useState<{ goal: Goal; progress: HabitProgress } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => { setRunning(await runningGoal(db, game.key)); setLoaded(true); }, [db, game.key]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function add() {
    setAdding(true);
    try {
      await addGameGoal(db, game.key, { everyDays: 1, lengthDays: game.goalDays });
      await load();
      await ensurePermission();
      await rescheduleReminders(db);
    } finally {
      setAdding(false);
    }
  }

  if (!loaded) return null;
  if (!running) {
    return (
      <Pressable style={[s.buttonOutline, { marginTop: 10 }, adding && { opacity: 0.6 }]} disabled={adding} onPress={add}>
        <Text style={s.buttonOutlineText}>Make it a goal: daily for {game.goalDays} days</Text>
      </Pressable>
    );
  }
  const p = running.progress;
  return (
    <View style={{ marginTop: 10, gap: 4 }}>
      <Text style={s.text}>
        Your goal
        <Text style={s.muted}>  day {Math.max(1, p.day)} of {p.totalDays}{p.streak > 1 ? ` · ${p.streak} in a row` : ''}</Text>
      </Text>
      <HabitCheckIn goal={running.goal} progress={p} onChanged={load} />
    </View>
  );
}

export default function GamesScreen() {
  const db = useSQLiteContext();
  const [sudoku, setSudoku] = useState<GamePlay[]>([]);
  const [quick, setQuick] = useState<QuickLookPlay[]>([]);

  useFocusEffect(useCallback(() => {
    listPlays(db, SUDOKU).then(setSudoku);
    listPlays(db, QUICK_LOOK).then((p) => setQuick(p as QuickLookPlay[]));
  }, [db]));

  // Quick Look: where you are, and progress within the same scene (flash times don't compare across scenes).
  const open = quick.find((x) => !x.completedAt && x.seconds >= 1);
  const done = quick.filter((x) => x.completedAt);
  const last = done[0];
  const first = last && [...done].reverse().find((x) => x.level === last.level);
  const quickSub = [
    open ? `Continue, ${clock(Math.max(0, SESSION_SECONDS - open.seconds))} left` : null,
    last ? `${sceneLabel(last.level)}: ${first && first !== last ? `from ${first.state.resultMs} ` : ''}` +
      `${first && first !== last ? 'to ' : ''}${last.state.resultMs} ms` : null,
  ].filter(Boolean).join(' · ');

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={[s.card, { gap: 0 }]}>
        <Text style={s.h2}>Quick Look</Text>
        <Text style={s.muted}>Catch what flashes by. It speeds up as you do.</Text>
        <Row title="10-minute session" sub={quickSub || null} href="/games/quick-look" />
        <GoalLine game={gameInfo(QUICK_LOOK)!} />
      </View>

      <View style={[s.card, { gap: 0 }]}>
        <Text style={s.h2}>Sudoku</Text>
        <Text style={s.muted}>Every puzzle can be solved by logic, never by guessing.</Text>
        {SUDOKU_LEVELS.map(({ key, label }) => {
          const mine = sudoku.filter((x) => x.level === key);
          const paused = mine.find((x) => !x.completedAt);
          const solved = mine.filter((x) => x.completedAt);
          const clean = solved.filter((x) => !x.hints); // best time only counts without hints
          const best = clean.length ? Math.min(...clean.map((x) => x.seconds)) : null;
          const sub = [
            paused && paused.seconds >= 1 ? `Continue at ${clock(paused.seconds)}` : null,
            solved.length ? `${solved.length} solved${best != null ? `, best ${clock(best)}` : ''}` : null,
          ].filter(Boolean).join(' · ');
          return <Row key={key} title={label} sub={sub} href={{ pathname: '/games/sudoku', params: { level: key } }} />;
        })}
        <GoalLine game={gameInfo(SUDOKU)!} />
      </View>
      <Text style={s.muted}>For another rhythm or length, add a Brain game goal under Goals.</Text>
    </ScrollView>
  );
}
