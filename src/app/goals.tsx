import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  addGoal, extendGoal, frequentActivityTypes, getBirthYear, listCheckIns, listGoals, setBirthYear, setGoalStatus, setGoalTarget,
} from '../data/repo';
import type { Goal, GoalKind, GoalMetric } from '../data/schema';
import {
  addDays, describeHabit, habitEndDate, habitProgress, isoDate, lengthLabel, roundLength, unitLabel, type HabitProgress,
} from '../goals/habit';
import { GAMES, gameInfo } from '../games/games';
import { addGameGoal } from '../games/plays';
import { HabitCheckIn } from '../components/HabitCheckIn';
import { ensurePermission, onCheckInsChanged, rescheduleReminders } from '../notifications/reminders';
import {
  describeGoal, formatGoalValue, mondayOf, pulseThreshold, suggestTarget, weekly, type Suggestion, type WeekValue,
} from '../goals/progress';
import { CHART } from '../ui/BarChart';
import { Meter } from '../components/Meter';
import { colors, s } from '../ui/theme';

type Kind = GoalKind | 'game' | 'other';
const KINDS: { key: Kind; label: string }[] = [
  { key: 'sleep', label: 'Sleep' },
  { key: 'steps', label: 'Steps' },
  { key: 'pulse', label: 'Pulse up' },
  { key: 'activity', label: 'Activity' },
  { key: 'habit', label: 'Habit' },
  { key: 'game', label: 'Brain game' },
  { key: 'other', label: 'Other' },
];
const HABIT_EVERY = [
  { days: 1, label: 'Every day' }, { days: 2, label: 'Every 2 days' }, { days: 3, label: 'Every 3 days' },
  { days: 7, label: 'Once a week' },
];
const HABIT_LENGTHS = [7, 14, 21, 30, 42, 90];

/** Step size of the − / + buttons */
const STEP: Record<GoalMetric, number> = { sleep: 5, steps: 250, activity: 1, pulse: 15, vigorous: 5, intensity: 10 };
const MIN: Record<GoalMetric, number> = { sleep: 5 * 60, steps: 1000, activity: 1, pulse: 15, vigorous: 10, intensity: 30 };
const MAX: Record<GoalMetric, number> = { sleep: 10 * 60, steps: 30000, activity: 7, pulse: 600, vigorous: 300, intensity: 600 };
const clamp = (m: GoalMetric, v: number) => Math.min(MAX[m], Math.max(MIN[m], v));

function Stepper({ metric, value, onChange }: { metric: GoalMetric; value: number; onChange: (v: number) => void }) {
  const btn = (label: string, delta: number) => (
    <Pressable onPress={() => onChange(clamp(metric, value + delta))} style={[s.buttonOutline, { paddingVertical: 6, minWidth: 44 }]}
      accessibilityLabel={delta > 0 ? 'Increase target' : 'Decrease target'}>
      <Text style={s.buttonOutlineText}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[s.row, { gap: 12 }]}>
      {btn('−', -STEP[metric])}
      <Text style={{ fontSize: 20, fontWeight: '600', color: colors.text, minWidth: 70, textAlign: 'center' }}>
        {formatGoalValue(metric, value)}
      </Text>
      {btn('+', STEP[metric])}
    </View>
  );
}

/** Past weeks as hit (✓) or missed (–). Symbol + fill, never colour alone. */
function WeekDots({ weeks }: { weeks: WeekValue[] }) {
  return (
    <View style={[s.row, { gap: 4 }]}>
      {weeks.map((w) => (
        <View key={w.week} style={{
          width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
          backgroundColor: w.hit ? CHART.mark : 'transparent', borderWidth: w.hit ? 0 : 1, borderColor: colors.border,
        }}>
          <Text style={{ fontSize: 12, color: w.hit ? '#fff' : colors.muted }}>{w.hit ? '✓' : '–'}</Text>
        </View>
      ))}
    </View>
  );
}

/** One dot per day (or per round for every-N-days habits). Symbol + fill, never colour alone. */
function HabitDots({ progress }: { progress: HabitProgress }) {
  const size = progress.blocks.length > 45 ? 14 : 20;
  return (
    <View style={[s.row, { gap: 4, flexWrap: 'wrap' }]}>
      {progress.blocks.map((b) => {
        const hit = b.status === 'hit';
        const missed = b.status === 'missed';
        const open = b.status === 'open';
        return (
          <View key={b.start} style={{
            width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
            backgroundColor: hit ? CHART.mark : 'transparent',
            borderWidth: hit ? 0 : open ? 2 : 1, borderColor: open ? CHART.mark : colors.border,
          }}>
            {size >= 18 && <Text style={{ fontSize: 11, color: hit ? '#fff' : colors.muted }}>{hit ? '✓' : missed ? '✗' : ''}</Text>}
          </View>
        );
      })}
    </View>
  );
}

const EXTEND_OPTIONS = [7, 14, 30];

function HabitCard({ goal, onChanged }: { goal: Goal; onChanged: () => void }) {
  const db = useSQLiteContext();
  const [progress, setProgress] = useState<HabitProgress | null>(null);
  const load = useCallback(async () => setProgress(habitProgress(goal, await listCheckIns(db, goal.id))), [db, goal]);
  useEffect(() => { load(); }, [load]);
  if (!progress) return null;

  const every = goal.everyDays ?? 1;
  const p = progress;
  const active = goal.status === 'active';
  const decided = p.hits + p.missed;

  async function extend(days: number) {
    const length = roundLength((goal.lengthDays ?? 0) + days, every);
    await extendGoal(db, goal.id, length, habitEndDate(p.startDate, length));
    onChanged();
  }

  return (
    <View style={[s.card, !active && { opacity: 0.55 }]}>
      <Text style={s.h2}>{goal.title}</Text>
      <Text style={s.muted}>
        {describeHabit(every, goal.lengthDays ?? 0)} · {p.startDate} – {p.endDate}
      </Text>
      {goal.why ? <Text style={s.muted}>{goal.why}</Text> : null}

      {active && !p.finished && (
        <>
          <Text style={s.text}>
            Day {Math.max(1, p.day)} of {p.totalDays}
            {decided > 0 && ` · kept ${p.hits} of ${decided} ${unitLabel(every, decided)}`}
            {p.streak > 1 && ` · ${p.streak} in a row`}
          </Text>
          <HabitCheckIn goal={goal} progress={p} onChanged={() => { load(); }} />
        </>
      )}
      <HabitDots progress={p} />

      {active && p.finished && (
        <>
          <Text style={s.text}>
            {p.missed === 0 ? 'Finished, all the way! 🎉' : 'Finished.'} Kept {p.hits} of {p.blocks.length}{' '}
            {unitLabel(every, p.blocks.length)}. Keep going?
          </Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {[...new Set([...EXTEND_OPTIONS, goal.lengthDays ?? 30])].sort((a, b) => a - b).map((d) => (
              <Pressable key={d} style={[s.buttonOutline, { paddingVertical: 8 }]} onPress={() => extend(d)}>
                <Text style={s.buttonOutlineText}>+{lengthLabel(roundLength(d, every))}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      {!active && <Text style={s.muted}>{goal.status === 'done' ? 'Done ✓' : 'Dropped'}</Text>}
      {active ? (
        <View style={s.row}>
          <Pressable style={s.buttonOutline} onPress={async () => { await setGoalStatus(db, goal.id, 'done'); onChanged(); }}>
            <Text style={s.buttonOutlineText}>Mark done</Text>
          </Pressable>
          <Pressable onPress={async () => { await setGoalStatus(db, goal.id, 'dropped'); onChanged(); }}>
            <Text style={[s.muted, { color: colors.danger }]}>Drop</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={async () => { await setGoalStatus(db, goal.id, 'active'); onChanged(); }}>
          <Text style={[s.muted, { color: colors.accent }]}>Reactivate</Text>
        </Pressable>
      )}
    </View>
  );
}

function GoalCard({ goal, onChanged }: { goal: Goal; onChanged: () => void }) {
  if (goal.metric === 'habit') return <HabitCard goal={goal} onChanged={onChanged} />;
  return <TrackedGoalCard goal={goal} onChanged={onChanged} />;
}

function TrackedGoalCard({ goal, onChanged }: { goal: Goal; onChanged: () => void }) {
  const db = useSQLiteContext();
  const [weeks, setWeeks] = useState<WeekValue[]>([]);
  const [latest, setLatest] = useState<string | null>(null);
  const tracked = goal.metric != null && goal.target != null;
  const fromGarmin = goal.metric === 'vigorous' || goal.metric === 'intensity';
  const [birthYear, setBirth] = useState<number | null>(null);

  useEffect(() => {
    getBirthYear(db).then((by) => {
      setBirth(by);
      if (tracked) weekly(db, goal, 9, by).then(setWeeks);
    });
    if (fromGarmin) {
      db.getFirstAsync<{ d: string | null }>("SELECT MAX(date) AS d FROM measurements WHERE kind = 'vigorous_min'")
        .then((r) => setLatest(r?.d ?? null));
    }
  }, [db, goal, tracked, fromGarmin]);

  const thisWeek = mondayOf();
  const current = weeks.find((w) => w.week === thisWeek);
  const past = weeks.filter((w) => w.week !== thisWeek).slice(-8);
  const hits = past.filter((w) => w.hit).length;
  const m = goal.metric as GoalMetric;

  return (
    <View style={[s.card, goal.status !== 'active' && { opacity: 0.55 }]}>
      <Text style={s.h2}>{goal.title}</Text>
      {goal.why ? <Text style={s.muted}>{goal.why}</Text> : null}

      {tracked && goal.status === 'active' && (
        <>
          <Text style={s.text}>
            This week{m === 'sleep' || m === 'steps' ? ' so far' : ''}:{' '}
            <Text style={{ fontWeight: '600' }}>
              {current ? formatGoalValue(m, current.value) : m === 'sleep' || m === 'steps' ? '–' : formatGoalValue(m, 0)}
            </Text>
            {m === 'activity' ? ` of ${goal.target} days` : `  (target ${formatGoalValue(m, goal.target!)})`}
          </Text>
          <Meter fraction={current ? current.value / goal.target! : 0} />
          {m === 'pulse' && birthYear != null && (
            <Text style={s.muted}>
              Counts sessions with an average pulse of {pulseThreshold(birthYear)} bpm or more (70% of 220 − age).
            </Text>
          )}
          {fromGarmin && (
            <Text style={s.muted}>
              {latest ? `From Garmin data up to ${latest}. ` : 'No Garmin intensity data yet. '}
              Run the Garmin script on your Mac (or import a Garmin export) to update.
            </Text>
          )}
          {past.length > 0 && (
            <>
              <WeekDots weeks={past} />
              <Text style={s.muted}>Hit {hits} of the last {past.length} weeks</Text>
            </>
          )}
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={s.muted}>Target</Text>
            <Stepper metric={m} value={goal.target!} onChange={async (v) => { await setGoalTarget(db, goal.id, v); onChanged(); }} />
          </View>
        </>
      )}

      <Text style={s.muted}>
        {goal.status === 'active' ? '' : goal.status === 'done' ? 'Done ✓  ' : 'Dropped  '}
        {goal.targetDate ? `Target date ${goal.targetDate}` : ''}
      </Text>
      {goal.status === 'active' ? (
        <View style={s.row}>
          <Pressable style={s.buttonOutline} onPress={async () => { await setGoalStatus(db, goal.id, 'done'); onChanged(); }}>
            <Text style={s.buttonOutlineText}>Mark done</Text>
          </Pressable>
          <Pressable onPress={async () => { await setGoalStatus(db, goal.id, 'dropped'); onChanged(); }}>
            <Text style={[s.muted, { color: colors.danger }]}>Drop</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={async () => { await setGoalStatus(db, goal.id, 'active'); onChanged(); }}>
          <Text style={[s.muted, { color: colors.accent }]}>Reactivate</Text>
        </Pressable>
      )}
    </View>
  );
}

function NewGoal({ onAdded }: { onAdded: () => void }) {
  const db = useSQLiteContext();
  const [kind, setKind] = useState<Kind>('sleep');
  const [types, setTypes] = useState<string[]>([]);
  const [activityType, setActivityType] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [birthYear, setBirth] = useState<number | null>(null);
  const [birthInput, setBirthInput] = useState('');
  const [game, setGame] = useState(GAMES[0].key);
  const [everyDays, setEveryDays] = useState(1);
  const [lengthInput, setLengthInput] = useState('30');
  const [startTomorrow, setStartTomorrow] = useState(false);

  useEffect(() => { getBirthYear(db).then(setBirth); }, [db]);

  useEffect(() => {
    frequentActivityTypes(db).then((t) => { setTypes(t); setActivityType((a) => a ?? t[0] ?? 'gym'); });
  }, [db]);

  useEffect(() => {
    if (kind === 'other' || kind === 'habit' || kind === 'game' || (kind === 'activity' && !activityType) || (kind === 'pulse' && !birthYear)) {
      setSuggestion(null); setTarget(null); return;
    }
    suggestTarget(db, kind, activityType ?? undefined, birthYear).then((sg) => { setSuggestion(sg); setTarget(sg.target); });
  }, [db, kind, activityType, birthYear]);

  async function saveBirthYear() {
    const y = Number(birthInput);
    const now = new Date().getFullYear();
    if (!Number.isInteger(y) || y < now - 100 || y > now - 10) return;
    await setBirthYear(db, y);
    setBirth(y);
  }

  const habitLength = roundLength(Math.max(1, Math.min(730, Number(lengthInput) || 0)), everyDays);
  const habitStart = addDays(isoDate(new Date()), startTomorrow ? 1 : 0);

  async function save() {
    if (kind === 'game') {
      if (!(Number(lengthInput) > 0)) return;
      await addGameGoal(db, game, { everyDays, lengthDays: habitLength, startTomorrow, why });
      await ensurePermission();
    } else if (kind === 'habit') {
      if (!title.trim() || !(Number(lengthInput) > 0)) return;
      await addGoal(db, {
        title, why, metric: 'habit', everyDays, lengthDays: habitLength, startDate: habitStart,
        targetDate: habitEndDate(habitStart, habitLength),
      });
      // First habit: ask for notifications now, when the reason is obvious. Asked only once by iOS.
      await ensurePermission();
    } else if (kind === 'other') {
      if (!title.trim()) return;
      await addGoal(db, { title, why });
    } else {
      if (target == null) return;
      const g = { metric: kind as GoalMetric, target, activityType: kind === 'activity' ? activityType : null };
      const auto = describeGoal(g);
      await addGoal(db, { ...g, title: auto.charAt(0).toUpperCase() + auto.slice(1), why });
    }
    setTitle(''); setWhy('');
    onAdded();
  }

  const m = kind as GoalMetric;
  return (
    <View style={s.card}>
      <Text style={s.h2}>New goal</Text>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {KINDS.map((k) => (
          <Pressable key={k.key} onPress={() => setKind(k.key)} style={[s.chip, kind === k.key && s.chipActive]}>
            <Text style={[s.text, kind === k.key && { color: '#fff' }]}>{k.label}</Text>
          </Pressable>
        ))}
      </View>

      {kind === 'activity' && (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {types.map((t) => (
            <Pressable key={t} onPress={() => setActivityType(t)} style={[s.chip, activityType === t && s.chipActive]}>
              <Text style={[s.text, activityType === t && { color: '#fff' }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {kind === 'pulse' && !birthYear && (
        <>
          <Text style={s.text}>
            Pulse up uses your age to estimate your max heart rate (220 − age). Which year were you born? It's stored on
            this phone only.
          </Text>
          <View style={s.row}>
            <TextInput style={[s.input, { flex: 1 }]} value={birthInput} onChangeText={setBirthInput}
              placeholder="Birth year, e.g. 1976" keyboardType="number-pad" maxLength={4} />
            <Pressable style={s.buttonOutline} onPress={saveBirthYear}><Text style={s.buttonOutlineText}>Save</Text></Pressable>
          </View>
        </>
      )}

      {kind !== 'other' && target != null && (
        <>
          <Text style={s.text}>
            {kind === 'sleep' && 'Average sleep per night, each week'}
            {kind === 'steps' && 'Average steps per day, each week'}
            {kind === 'activity' && `Days with ${activityType} each week`}
            {kind === 'pulse' && birthYear != null &&
              `Minutes per week of sessions that get your pulse up: an average of ${pulseThreshold(birthYear)} bpm or more ` +
              `(70% of your max, 220 − ${new Date().getFullYear() - birthYear}). Gym, cycling, running: any sport. ` +
              'A round of golf or a walk usually stays below.'}
          </Text>
          <Stepper metric={m} value={target} onChange={setTarget} />
          {suggestion?.baseline != null && (
            <Text style={s.muted}>
              Last 8 weeks: {formatGoalValue(m, suggestion.baseline)}
              {kind === 'activity' ? ' days a week' : kind === 'sleep' ? ' per night' : kind === 'steps' ? ' per day' : ' a week'}. Suggested:{' '}
              {formatGoalValue(m, suggestion.target)}, a small step up.
            </Text>
          )}
        </>
      )}

      {kind === 'other' && (
        <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder="e.g. Learn to swim crawl" />
      )}

      {(kind === 'habit' || kind === 'game') && (
        <>
          {kind === 'game' ? (
            <>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {GAMES.map((g) => (
                  <Pressable key={g.key} onPress={() => { setGame(g.key); setLengthInput(String(g.goalDays)); }}
                    style={[s.chip, game === g.key && s.chipActive]}>
                    <Text style={[s.text, game === g.key && { color: '#fff' }]}>{g.title}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={s.text}>{gameInfo(game)?.about}</Text>
            </>
          ) : (
            <>
              <Text style={s.text}>Something you answer yes or no to: you check in each day.</Text>
              <TextInput style={s.input} value={title} onChangeText={setTitle}
                placeholder="e.g. No sugar · No alcohol · Back stretches" />
            </>
          )}
          <Text style={s.muted}>How often</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {HABIT_EVERY.map((e) => (
              <Pressable key={e.days} onPress={() => setEveryDays(e.days)} style={[s.chip, everyDays === e.days && s.chipActive]}>
                <Text style={[s.text, everyDays === e.days && { color: '#fff' }]}>{e.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.muted}>For how long</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {HABIT_LENGTHS.map((d) => (
              <Pressable key={d} onPress={() => setLengthInput(String(d))}
                style={[s.chip, Number(lengthInput) === d && s.chipActive]}>
                <Text style={[s.text, Number(lengthInput) === d && { color: '#fff' }]}>{lengthLabel(d)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={s.row}>
            <TextInput style={[s.input, { width: 80 }]} value={lengthInput} onChangeText={setLengthInput}
              keyboardType="number-pad" maxLength={3} accessibilityLabel="Length in days" />
            <Text style={s.text}>days</Text>
          </View>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {[false, true].map((t) => (
              <Pressable key={String(t)} onPress={() => setStartTomorrow(t)} style={[s.chip, startTomorrow === t && s.chipActive]}>
                <Text style={[s.text, startTomorrow === t && { color: '#fff' }]}>{t ? 'Start tomorrow' : 'Start today'}</Text>
              </Pressable>
            ))}
          </View>
          {Number(lengthInput) > 0 && (
            <Text style={s.muted}>
              {kind === 'game' ? gameInfo(game)?.goalTitle : title.trim() || 'Your habit'}, {describeHabit(everyDays, habitLength)}: {habitStart} – {habitEndDate(habitStart, habitLength)}.
              {' '}You can extend it when it's done.
            </Text>
          )}
        </>
      )}
      <TextInput style={s.input} value={why} onChangeText={setWhy} placeholder="Why does it matter? (optional)" />
      <Pressable style={s.button} onPress={save}><Text style={s.buttonText}>Add goal</Text></Pressable>
    </View>
  );
}

export default function GoalsScreen() {
  const db = useSQLiteContext();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    setGoals(await listGoals(db));
    rescheduleReminders(db); // goals added, extended, done or dropped
  }, [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => onCheckInsChanged(load), [load]);

  const active = goals.filter((g) => g.status === 'active');
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {adding || active.length === 0 ? (
        <NewGoal onAdded={() => { setAdding(false); load(); }} />
      ) : (
        <Pressable style={s.buttonOutline} onPress={() => setAdding(true)}>
          <Text style={s.buttonOutlineText}>+ New goal</Text>
        </Pressable>
      )}
      {goals.map((g) => <GoalCard key={`${g.id}-${g.target}-${g.lengthDays}-${g.status}`} goal={g} onChanged={load} />)}
    </ScrollView>
  );
}
