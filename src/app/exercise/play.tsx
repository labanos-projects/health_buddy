import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { addActivity, findDuplicateActivity, getMeta, setMeta } from '../../data/repo';
import { ExercisePicture } from '../../components/ExercisePicture';
import { Meter } from '../../components/Meter';
import { isoDate } from '../../goals/habit';
import { useCues } from '../../workouts/cues';
import { getDraft } from '../../workouts/draft';
import { useExercises } from '../../workouts/exercises';
import { activityType, toSteps, type Step, type Workout } from '../../workouts/model';
import { clock } from '../../ui/format';
import { colors, s } from '../../ui/theme';

const SOUND = 'workout.sound';
/** Ending early after less than this isn't worth asking about */
const WORTH_SAVING_SEC = 60;
/** Beeps counting down to the end of a step: fewer on short ones, so they don't start with it */
const countdownFrom = (seconds: number) => (seconds >= 10 ? 5 : 3);

export default function PlayScreen() {
  const router = useRouter();
  const [workout] = useState(getDraft);
  const exercises = useExercises();
  useEffect(() => { if (!workout) router.dismissTo('/exercise'); }, [workout, router]);
  if (!workout || !exercises) return <View style={s.screen} />;
  return <Player workout={workout} nameOf={(x) => exercises.get(x)?.name ?? x}
    aboutOf={(x) => exercises.get(x)?.description ?? ''} sidesOf={(x) => exercises.get(x)?.sides ?? false} />;
}

function Player({ workout, nameOf, aboutOf, sidesOf }: {
  workout: Workout; nameOf: (slug: string) => string; aboutOf: (slug: string) => string; sidesOf: (slug: string) => boolean;
}) {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Screen stays on. Nice to have, so it may never stop a workout.
  useEffect(() => {
    activateKeepAwakeAsync('workout').catch(() => {});
    return () => { (async () => deactivateKeepAwake('workout'))().catch(() => {}); };
  }, []);

  const steps = useMemo(() => toSteps(workout), [workout]);
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(() => (steps[0]?.seconds ?? 0) * 1000);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState<{ seconds: number } | null>(null);
  const [sound, setSound] = useState(true);
  const cues = useCues(sound);

  // The clock runs on real time, so a slow moment in the app doesn't make a set longer.
  const now = useRef({ index: 0, left: (steps[0]?.seconds ?? 0) * 1000, last: Date.now(), active: 0, paused: false, over: false, spoken: -1 });
  const startedAt = useRef(new Date());

  useEffect(() => { getMeta(db, SOUND).then((v) => setSound(v !== '0')); }, [db]);

  const announce = useCallback((st: Step, afterBeep = false) => {
    const name = nameOf(st.exercise);
    const amount = st.reps != null ? `${st.reps} ` : '';
    const setNo = st.sets > 1 ? `. Set ${st.set} of ${st.sets}` : '';
    if (st.kind === 'ready') cues.say(`Get ready. ${amount}${name}`, afterBeep);
    else if (st.kind === 'rest') cues.say(st.set > 1 ? 'Rest' : `Rest. Next: ${name}`, afterBeep);
    else cues.say(st.reps != null ? `${amount}${name}${setNo}` : st.sets > 1 ? `${name}${setNo}` : `Start. ${name}`, afterBeep);
  }, [cues, nameOf]);

  const save = useCallback(async (seconds: number) => {
    const at = startedAt.current;
    const type = activityType(workout);
    const row = { date: isoDate(at), type, durationMin: Math.max(1, Math.round(seconds / 60)), note: workout.name, startAt: at.toISOString() };
    // Already here from a watch that recorded it too? Then don't count it twice.
    const dup = await findDuplicateActivity(db, {
      ...row, id: '', createdAt: '', updatedAt: '', source: 'manual', distanceKm: null,
    });
    if (!dup) await addActivity(db, row);
  }, [db, workout]);

  const finish = useCallback(async () => {
    const n = now.current;
    if (n.over) return;
    n.over = true;
    cues.finish();
    cues.say('Well done. That was it.', true);
    await save(n.active / 1000);
    setDone({ seconds: n.active / 1000 });
  }, [cues, save]);

  const go = useCallback((to: number) => {
    const n = now.current;
    if (n.over) return;
    if (to >= steps.length) { finish(); return; }
    n.index = Math.max(0, to);
    n.left = (steps[n.index].seconds ?? 0) * 1000;
    n.last = Date.now();
    n.spoken = -1;
    setIndex(n.index);
    setLeft(n.left);
    cues.change();
    announce(steps[n.index], true);
  }, [announce, cues, finish, steps]);

  // First announcement
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current || !steps.length) return;
    greeted.current = true;
    announce(steps[0]);
  }, [announce, steps]);

  useEffect(() => {
    const timer = setInterval(() => {
      const n = now.current;
      const t = Date.now();
      const dt = t - n.last;
      n.last = t;
      if (n.paused || n.over) return;
      n.active += dt;
      const st = steps[n.index];
      if (st?.seconds == null) return;
      n.left -= dt;
      if (n.left <= 0) { go(n.index + 1); return; }
      const sec = Math.ceil(n.left / 1000);
      if (sec !== n.spoken) {
        n.spoken = sec;
        setLeft(n.left);
        if (sec <= countdownFrom(st.seconds)) cues.tick();
        else if (st.kind === 'work' && sidesOf(st.exercise) && sec === Math.floor(st.seconds / 2)) cues.say('Switch sides');
      }
    }, 50);
    return () => clearInterval(timer);
  }, [cues, go, sidesOf, steps]);

  const setPause = useCallback((p: boolean) => { now.current.paused = p; now.current.last = Date.now(); setPaused(p); }, []);
  useEffect(() => {
    // A call or another app: hold the workout until the user is back.
    const sub = AppState.addEventListener('change', (st) => { if (st === 'background' && !now.current.over) setPause(true); });
    return () => sub.remove();
  }, [setPause]);

  const leave = () => router.dismissTo('/exercise');

  function end() {
    const wasPaused = now.current.paused;
    setPause(true);
    const seconds = now.current.active / 1000;
    const quit = () => { now.current.over = true; leave(); };
    if (seconds < WORTH_SAVING_SEC) { quit(); return; }
    Alert.alert('End the workout?', `You've done ${Math.round(seconds / 60)} min.`, [
      { text: 'Keep going', style: 'cancel', onPress: () => setPause(wasPaused) },
      { text: 'End and save', onPress: async () => { now.current.over = true; await save(seconds); leave(); } },
      { text: 'End without saving', style: 'destructive', onPress: quit },
    ]);
  }

  function toggleSound() { setSound(!sound); setMeta(db, SOUND, sound ? '0' : '1'); }

  const pad = { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12, paddingHorizontal: 16 };

  if (done) {
    return (
      <View style={[s.screen, pad, { justifyContent: 'center' }]}>
        <View style={[s.card, { gap: 12 }]}>
          <Text style={{ fontSize: 22, fontWeight: '600', color: colors.text }}>Well done!</Text>
          <Text style={s.text}>{workout.name}, {clock(done.seconds)}.</Text>
          <Text style={s.muted}>
            Saved as {activityType(workout) === 'yoga' ? 'yoga' : 'a gym session'} in your activities, so it counts for goals about that.
          </Text>
          <Pressable style={s.button} onPress={leave}><Text style={s.buttonText}>Done</Text></Pressable>
        </View>
      </View>
    );
  }

  const st = steps[index];
  if (!st) return <View style={s.screen} />;
  const picture = Math.max(140, Math.min(width - 64, height - insets.top - insets.bottom - 400, 360));
  const resting = st.kind !== 'work';
  const amount = st.reps != null ? `${st.reps} reps` : null;
  const setLine = workout.mode === 'sets' ? `Set ${st.set} of ${st.sets}` : `${st.item + 1} of ${workout.items.length}`;
  const seconds = Math.ceil(left / 1000);

  return (
    <View style={[s.screen, pad, { gap: 10 }]}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Pressable onPress={end} hitSlop={10} accessibilityRole="button" style={{ padding: 6 }}>
          <Text style={[s.text, { color: colors.accent }]}>End</Text>
        </Pressable>
        <Text style={s.muted} numberOfLines={1}>{workout.name}</Text>
        <Pressable onPress={toggleSound} hitSlop={10} accessibilityRole="button" accessibilityLabel={sound ? 'Turn sound off' : 'Turn sound on'} style={{ padding: 6 }}>
          <Ionicons name={sound ? 'volume-high-outline' : 'volume-mute-outline'} size={22} color={colors.accent} />
        </Pressable>
      </View>
      <Meter fraction={index / steps.length} />

      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }} alwaysBounceVertical={false}>
        <Text style={[s.text, { fontWeight: '600', color: resting ? colors.muted : colors.accent }]}>
          {st.kind === 'ready' ? 'Get ready' : st.kind === 'rest' ? 'Rest, then' : 'Go'}
        </Text>
        <Text style={{ fontSize: 26, fontWeight: '700', color: colors.text, textAlign: 'center' }}>{nameOf(st.exercise)}</Text>
        <Text style={s.muted}>{setLine}{resting && st.reps != null ? ` · ${st.reps} reps` : ''}</Text>
        <ExercisePicture slug={st.exercise} size={picture} />
        <Text style={{ fontSize: st.seconds == null ? 44 : 64, lineHeight: 72, fontWeight: '700', fontVariant: ['tabular-nums'], color: resting ? colors.muted : colors.accent }}
          accessibilityLabel={st.seconds == null ? amount ?? '' : `${seconds} seconds left`}>
          {st.seconds == null ? amount : seconds}
        </Text>
        <Text style={[s.muted, { textAlign: 'center', minHeight: 34 }]}>{paused ? 'Paused' : aboutOf(st.exercise)}</Text>
      </ScrollView>

      {st.seconds == null ? (
        <Pressable style={[s.button, { paddingVertical: 18 }]} disabled={paused} onPress={() => go(index + 1)} accessibilityRole="button">
          <Text style={[s.buttonText, { fontSize: 18 }]}>{index === steps.length - 1 ? 'Last set done' : 'Set done'}</Text>
        </Pressable>
      ) : resting && workout.mode === 'sets' ? (
        <Pressable style={[s.buttonOutline, { paddingVertical: 18 }]} onPress={() => { setPause(false); go(index + 1); }} accessibilityRole="button">
          <Text style={[s.buttonOutlineText, { fontSize: 18 }]}>I'm ready</Text>
        </Pressable>
      ) : null}
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Control icon="play-skip-back-outline" label="Back" disabled={index === 0} onPress={() => go(index - 1)} />
        <Control icon={paused ? 'play' : 'pause'} label={paused ? 'Carry on' : 'Pause'} onPress={() => setPause(!paused)} />
        <Control icon="play-skip-forward-outline" label="Skip" onPress={() => go(index + 1)} />
      </View>
    </View>
  );
}

function Control({ icon, label, disabled, onPress }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 8, opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={26} color={colors.accent} />
      <Text style={{ fontSize: 13, color: colors.accent }}>{label}</Text>
    </Pressable>
  );
}
