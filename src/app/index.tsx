import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  getBirthYear, listActivities, listCheckIns, listGoals, listGolfRounds, listMeasurements, listSleep,
} from '../data/repo';
import type { Activity, Goal, GoalMetric, GolfRound, Measurement, SleepNight } from '../data/schema';
import { appleHealthAvailable, getLastSync, syncAppleHealth } from '../health/appleHealth';
import { autoBackup } from '../backup/icloud';
import { describeGoal, formatGoalValue, mondayOf, weekly } from '../goals/progress';
import { Meter } from '../components/Meter';
import { HabitCheckIn } from '../components/HabitCheckIn';
import { gameOf } from '../games/games';
import { onCheckInsChanged } from '../notifications/reminders';
import { addDays, habitProgress, isoDate, type HabitProgress } from '../goals/habit';
import { lastWeek, savedReview } from '../week/gather';
import { dayLabel, hm, originLabel, thousands } from '../ui/format';
import { colors, s } from '../ui/theme';

/** Re-sync Apple Health quietly when the app opens, at most this often (only once it has been connected). */
const AUTO_SYNC_MS = 30 * 60_000;

type IconName = keyof typeof Ionicons.glyphMap;

function Tile({ icon, label, value, sub, onPress }: { icon: IconName; label: string; value: string; sub?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[s.card, { flexBasis: '47%', flexGrow: 1, gap: 2, padding: 12 }]}>
      <View style={[s.row, { gap: 6 }]}>
        <Ionicons name={icon} size={16} color={colors.accent} />
        <Text style={s.muted}>{label}</Text>
      </View>
      <Text style={{ fontSize: 24, fontWeight: '600', color: colors.text }}>{value}</Text>
      {sub ? <Text style={s.muted}>{sub}</Text> : null}
    </Pressable>
  );
}

interface GoalWeek { goal: Goal; value: number }
interface HabitToday { goal: Goal; progress: HabitProgress }

export default function OverviewScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [night, setNight] = useState<SleepNight | null>(null);
  const [steps, setSteps] = useState<Measurement[]>([]);
  const [rhr, setRhr] = useState<Measurement | null>(null);
  const [vo2, setVo2] = useState<Measurement | null>(null);
  const [pulseWeek, setPulseWeek] = useState<number | null>(null);
  const [goals, setGoals] = useState<GoalWeek[]>([]);
  const [habits, setHabits] = useState<HabitToday[]>([]);
  /** Last week's check-in: still to do, or the focus that came out of it */
  const [week, setWeek] = useState<{ ready: boolean; focus: string | null }>({ ready: false, focus: null });
  const [recent, setRecent] = useState<Activity[]>([]);
  const [golf, setGolf] = useState<GolfRound | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const by = await getBirthYear(db);
    setNight((await listSleep(db, 1))[0] ?? null);
    setSteps(await listMeasurements(db, 'steps', 8));
    setRhr((await listMeasurements(db, 'resting_hr', 1))[0] ?? null);
    setVo2((await listMeasurements(db, 'vo2max', 1))[0] ?? null);
    setRecent(await listActivities(db, 5));
    setGolf((await listGolfRounds(db, 1))[0] ?? null);
    setLastSync(await getLastSync(db));

    const thisWeek = mondayOf();
    if (by) {
      const w = await weekly(db, { metric: 'pulse', target: 0, activityType: null }, 1, by);
      setPulseWeek(w.find((x) => x.week === thisWeek)?.value ?? 0);
    } else {
      setPulseWeek(null);
    }

    const allGoals = await listGoals(db);
    const today = isoDate(new Date());
    const running: HabitToday[] = [];
    for (const g of allGoals.filter((x) => x.status === 'active' && x.metric === 'habit')) {
      const progress = habitProgress(g, await listCheckIns(db, g.id));
      // Show until finished, plus the day after the end so the last day can still be answered.
      // Brain games answer themselves, so they end on the last day.
      if (gameOf(g) && today > progress.endDate) continue;
      if (today >= progress.startDate && !(progress.finished && today > progress.endDate && progress.answers.has(progress.endDate))) {
        running.push({ goal: g, progress });
      }
    }
    setHabits(running);

    const active = allGoals.filter((g) => g.status === 'active' && g.metric && g.metric !== 'habit' && g.target != null);
    const rows: GoalWeek[] = [];
    for (const g of active) {
      const w = await weekly(db, g, 1, by);
      rows.push({ goal: g, value: w.find((x) => x.week === thisWeek)?.value ?? 0 });
    }
    setGoals(rows);

    const review = await savedReview(db, lastWeek());
    setWeek({ ready: !review, focus: review?.accepted ? review.focus : null });
    setLoaded(true);
  }, [db]);

  const autoSync = useCallback(async () => {
    await autoBackup(db); // at most once a day, only if turned on; quiet
    if (!appleHealthAvailable()) return;
    const last = await getLastSync(db);
    if (!last || Date.now() - new Date(last).getTime() < AUTO_SYNC_MS) return;
    try {
      await syncAppleHealth(db);
      load();
    } catch {
      // Quiet background refresh; More → Apple Health shows errors when syncing by hand.
    }
  }, [db, load]);

  useFocusEffect(useCallback(() => { load(); autoSync(); }, [load, autoSync]));
  useEffect(() => onCheckInsChanged(load), [load]);

  // The last 7 full days: today isn't over yet, and days without data don't reach further back.
  const today = isoDate(new Date());
  const fullDays = steps.filter((m) => m.date < today && m.date >= addDays(today, -7));
  const stepsAvg = fullDays.length ? fullDays.reduce((t, m) => t + m.value, 0) / fullDays.length : null;
  const empty = loaded && !night && !steps.length && !recent.length && !golf && !habits.length;

  if (empty) {
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <View style={s.card}>
          <Text style={s.h2}>Welcome to Health Buddy</Text>
          <Text style={s.text}>
            Bring in your data to get started. It stays on this phone.
          </Text>
          {appleHealthAvailable() && (
            <Pressable style={s.button} onPress={() => router.push('/more/health', { withAnchor: true })}>
              <Text style={s.buttonText}>Connect Apple Health</Text>
            </Pressable>
          )}
          <Pressable style={s.buttonOutline} onPress={() => router.push('/more/garmin', { withAnchor: true })}>
            <Text style={s.buttonOutlineText}>Import Garmin history</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {week.ready && (
        <Pressable style={[s.card, s.row]} onPress={() => router.push('/more/week', { withAnchor: true })} accessibilityRole="button">
          <Ionicons name="calendar-outline" size={22} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={s.h2}>Your week is ready</Text>
            <Text style={s.muted}>How it went, and one thing for this one</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      )}
      {habits.length > 0 && (
        <View style={s.card}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={s.h2}>Check in</Text>
            <Pressable onPress={() => router.push('/goals')}><Text style={[s.muted, { color: colors.accent }]}>Goals ›</Text></Pressable>
          </View>
          {habits.map(({ goal, progress }) => (
            <View key={goal.id} style={{ gap: 4 }}>
              <Text style={s.text}>
                <Text style={{ fontWeight: '600' }}>{goal.title}</Text>
                <Text style={s.muted}>  day {Math.max(1, progress.day)} of {progress.totalDays}
                  {progress.streak > 1 ? ` · ${progress.streak} in a row` : ''}</Text>
              </Text>
              <HabitCheckIn goal={goal} progress={progress} onChanged={load} />
            </View>
          ))}
        </View>
      )}
      <View style={[s.row, { flexWrap: 'wrap', alignItems: 'stretch' }]}>
        <Tile icon="moon-outline" label={night ? `Sleep · ${dayLabel(night.date)}` : 'Sleep'}
          value={night ? hm(night.asleepMin) : '–'}
          sub={night?.deepMin != null ? `deep ${hm(night.deepMin)} · REM ${hm(night.remMin)}` : undefined}
          onPress={() => router.push('/more/trends', { withAnchor: true })} />
        <Tile icon="footsteps-outline" label={steps[0] ? `Steps · ${dayLabel(steps[0].date)}` : 'Steps'}
          value={steps[0] ? thousands(steps[0].value) : '–'}
          sub={stepsAvg != null ? `7-day avg ${thousands(stepsAvg)}` : undefined}
          onPress={() => router.push('/more/trends', { withAnchor: true })} />
        <Tile icon="pulse-outline" label="Pulse up this week"
          value={pulseWeek != null ? `${Math.round(pulseWeek)} min` : '–'}
          sub={pulseWeek == null ? 'Set a Pulse up goal' : undefined}
          onPress={() => router.push('/goals')} />
        <Tile icon="heart-outline" label="Resting pulse"
          value={rhr ? `${rhr.value} bpm` : '–'}
          sub={[rhr ? dayLabel(rhr.date) : null, vo2 ? `VO2max ${vo2.value}` : null].filter(Boolean).join(' · ') || undefined} />
      </View>

      <View style={s.card}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.h2}>This week</Text>
          <Pressable onPress={() => router.push('/goals')}><Text style={[s.muted, { color: colors.accent }]}>Goals ›</Text></Pressable>
        </View>
        {week.focus && (
          <Pressable onPress={() => router.push('/more/week', { withAnchor: true })}>
            <Text style={s.text}><Text style={s.muted}>Focus: </Text>{week.focus}</Text>
          </Pressable>
        )}
        {goals.length === 0 && habits.length === 0 && <Text style={s.muted}>No goals yet. Set one under Goals, and its progress shows here.</Text>}
        {goals.map(({ goal, value }) => {
          const m = goal.metric as GoalMetric;
          return (
            <Pressable key={goal.id} onPress={() => router.push('/goals')} style={{ gap: 4 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={[s.text, { flex: 1 }]} numberOfLines={1}>{goal.title || describeGoal(goal)}</Text>
                <Text style={[s.text, { fontVariant: ['tabular-nums'] }]}>
                  {formatGoalValue(m, value)} / {formatGoalValue(m, goal.target!)}
                </Text>
              </View>
              <Meter fraction={value / goal.target!} />
            </Pressable>
          );
        })}
      </View>

      <View style={s.card}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.h2}>Recent activity</Text>
          <Pressable onPress={() => router.push('/more/log', { withAnchor: true })}><Text style={[s.muted, { color: colors.accent }]}>+ Log</Text></Pressable>
        </View>
        {recent.map((a) => (
          <Text key={a.id} style={s.text}>
            {dayLabel(a.date)} · {a.type}
            {a.durationMin != null ? ` · ${Math.round(a.durationMin)} min` : ''}
            {a.distanceKm != null ? ` · ${a.distanceKm} km` : ''}
            {a.avgHr != null ? ` · ♥ ${a.avgHr}` : ''}
            {originLabel(a.origin)}
          </Text>
        ))}
        {golf && (
          <Text style={s.text}>
            Last golf: {dayLabel(golf.date)} · {golf.course ?? 'unknown course'} · {golf.strokes ?? '–'} strokes
            {golf.stableford != null ? ` · ${golf.stableford} pts` : ''}
          </Text>
        )}
      </View>

      {appleHealthAvailable() && (
        <Pressable onPress={() => router.push('/more/health', { withAnchor: true })}>
          <Text style={s.muted}>
            {lastSync ? `Apple Health synced ${new Date(lastSync).toLocaleString()}` : 'Apple Health not connected'} ›
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
