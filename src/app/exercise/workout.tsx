import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import Ionicons from '@expo/vector-icons/Ionicons';
import { deleteWorkout, listWorkouts, upsertWorkout } from '../../data/repo';
import { ExercisePicture } from '../../components/ExercisePicture';
import { DRAFT, getDraft, setDraft } from '../../workouts/draft';
import { useExercises } from '../../workouts/exercises';
import { BUILT_IN } from '../../workouts/library';
import { amountLabel, describe, fitItem, type Workout, type WorkoutItem, type WorkoutMode } from '../../workouts/model';
import { colors, s } from '../../ui/theme';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function Stepper({ label, value, unit, step, min, max, onChange }: {
  label: string; value: number; unit?: string; step: number; min: number; max: number; onChange: (v: number) => void;
}) {
  const btn = (sign: 1 | -1) => (
    <Pressable onPress={() => onChange(clamp(value + sign * step, min, max))} hitSlop={4} accessibilityRole="button"
      accessibilityLabel={`${label}: ${sign > 0 ? 'more' : 'less'}`}
      style={{ width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={s.buttonOutlineText}>{sign > 0 ? '+' : '−'}</Text>
    </Pressable>
  );
  return (
    <View style={[s.row, { gap: 6 }]}>
      {btn(-1)}
      <Text style={[s.text, { minWidth: 52, textAlign: 'center', fontVariant: ['tabular-nums'] }]}>{value}{unit}</Text>
      {btn(1)}
    </View>
  );
}

function IconButton({ name, label, disabled, danger, onPress }: {
  name: keyof typeof Ionicons.glyphMap; label: string; disabled?: boolean; danger?: boolean; onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={{ padding: 6, opacity: disabled ? 0.25 : 1 }}>
      <Ionicons name={name} size={20} color={danger ? colors.danger : colors.accent} />
    </Pressable>
  );
}

export default function WorkoutScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; edit?: string }>();
  const exercises = useExercises();
  const [w, setW] = useState<Workout | null>(null);
  const [editing, setEditing] = useState(params.edit === '1');
  const [changed, setChanged] = useState(false);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  // Load once; coming back from the player keeps what's on screen.
  useFocusEffect(useCallback(() => {
    if (w) return;
    (async () => {
      const found = params.id === DRAFT ? getDraft()
        : BUILT_IN.find((x) => x.id === params.id) ?? (await listWorkouts(db)).find((x) => x.id === params.id);
      if (found) setW(found); else router.dismissTo('/exercise');
    })();
  }, [db, params.id, router, w]));

  if (!w || !exercises) return <View style={s.screen} />;
  const builtIn = BUILT_IN.some((x) => x.id === w.id);
  const unsaved = w.id === DRAFT;
  const nameOf = (slug: string) => exercises.get(slug)?.name ?? slug;

  const change = (patch: Partial<Workout>) => { setW({ ...w, ...patch }); setChanged(true); };
  const setItem = (i: number, patch: Partial<WorkoutItem>) => change({ items: w.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const move = (i: number, by: number) => {
    const items = [...w.items];
    [items[i], items[i + by]] = [items[i + by], items[i]];
    change({ items });
  };
  const setMode = (mode: WorkoutMode) => {
    if (mode === w.mode) return;
    change({ mode, restSec: mode === 'sets' ? 60 : 10, items: w.items.map((x) => fitItem(x, mode, exercises.get(x.exercise))) });
  };

  async function save() {
    if (!w || !w.items.length) return;
    const ts = new Date().toISOString();
    // Ready-made ones stay as they are: a change is saved as the user's own copy.
    const own: Workout = builtIn || unsaved
      ? { ...w, id: randomUUID(), createdAt: ts, updatedAt: ts, name: w.name.trim() || 'My workout' }
      : { ...w, updatedAt: ts, name: w.name.trim() || 'My workout' };
    await upsertWorkout(db, own);
    setW(own); setChanged(false); setEditing(false); setAdding(false);
  }

  function remove() {
    Alert.alert('Delete this workout?', w!.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await deleteWorkout(db, w!.id); router.dismissTo('/exercise'); } },
    ]);
  }

  function start() { setDraft(w); router.push('/exercise/play'); }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: editing ? 'Edit workout' : 'Workout' }} />
      <View style={s.card}>
        {editing
          ? <TextInput style={s.input} value={w.name} onChangeText={(name) => change({ name })} maxLength={60} accessibilityLabel="Name" />
          : <Text style={{ fontSize: 22, fontWeight: '600', color: colors.text }}>{w.name}</Text>}
        {!editing && w.description ? <Text style={s.text}>{w.description}</Text> : null}
        <Text style={s.muted}>{describe(w)}</Text>

        {editing && (
          <>
            <View style={s.row}>
              {(['timed', 'sets'] as const).map((m) => (
                <Pressable key={m} onPress={() => setMode(m)} style={[s.chip, w.mode === m && s.chipActive]}>
                  <Text style={[s.text, w.mode === m && { color: '#fff' }]}>{m === 'timed' ? 'On the clock' : 'Sets and reps'}</Text>
                </Pressable>
              ))}
            </View>
            {w.mode === 'timed' && (
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={s.text}>Work</Text>
                <Stepper label="Work" value={w.workSec} unit=" s" step={5} min={10} max={180} onChange={(workSec) => change({ workSec })} />
              </View>
            )}
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={s.text}>{w.mode === 'timed' ? 'Rest' : 'Rest between sets'}</Text>
              <Stepper label="Rest" value={w.restSec} unit=" s" step={w.mode === 'timed' ? 5 : 15} min={0} max={300} onChange={(restSec) => change({ restSec })} />
            </View>
          </>
        )}

        {!editing && (
          <Pressable style={[s.button, !w.items.length && { opacity: 0.5 }]} disabled={!w.items.length} onPress={start}>
            <Text style={s.buttonText}>Start</Text>
          </Pressable>
        )}
        {(editing || changed || unsaved) && (
          <Pressable style={[editing ? s.button : s.buttonOutline, !w.items.length && { opacity: 0.5 }]} disabled={!w.items.length} onPress={save}>
            <Text style={editing ? s.buttonText : s.buttonOutlineText}>{builtIn ? 'Save as my own' : 'Save'}</Text>
          </Pressable>
        )}
        {!editing && (
          <Pressable style={{ alignSelf: 'center', padding: 6 }} onPress={() => setEditing(true)} accessibilityRole="button">
            <Text style={[s.muted, { color: colors.accent }]}>Change it</Text>
          </Pressable>
        )}
      </View>

      <View style={[s.card, { gap: 0 }]}>
        <Text style={s.h2}>Exercises</Text>
        {!editing && <Text style={s.muted}>Tap one to see how it's done.</Text>}
        {w.items.map((it, i) => (
          <View key={`${i}-${it.exercise}`} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.border, gap: 8 }}>
            <View style={s.row}>
              <Pressable style={[s.row, { flex: 1 }]} disabled={editing} onPress={() => setOpen(open === i ? null : i)} accessibilityRole="button">
                <ExercisePicture slug={it.exercise} size={48} />
                <View style={{ flex: 1 }}>
                  <Text style={s.text}>{nameOf(it.exercise)}</Text>
                  {w.mode === 'sets' && !editing && <Text style={s.muted}>{amountLabel(it)}</Text>}
                </View>
              </Pressable>
              {editing && (
                <>
                  <IconButton name="arrow-up" label={`Move ${nameOf(it.exercise)} up`} disabled={i === 0} onPress={() => move(i, -1)} />
                  <IconButton name="arrow-down" label={`Move ${nameOf(it.exercise)} down`} disabled={i === w.items.length - 1} onPress={() => move(i, 1)} />
                  <IconButton name="close" label={`Remove ${nameOf(it.exercise)}`} danger onPress={() => change({ items: w.items.filter((_, k) => k !== i) })} />
                </>
              )}
            </View>
            {editing && w.mode === 'sets' && (
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Stepper label="Sets" value={it.sets ?? 3} unit={it.sets === 1 ? ' set' : ' sets'} step={1} min={1} max={10} onChange={(sets) => setItem(i, { sets })} />
                <Text style={s.muted}>×</Text>
                {it.unit === 'sec'
                  ? <Stepper label="Seconds" value={it.reps ?? 30} unit=" s" step={5} min={5} max={300} onChange={(reps) => setItem(i, { reps })} />
                  : <Stepper label="Reps" value={it.reps ?? 10} unit=" reps" step={1} min={1} max={100} onChange={(reps) => setItem(i, { reps })} />}
              </View>
            )}
            {!editing && open === i && (
              <View style={{ alignItems: 'center', gap: 8 }}>
                <ExercisePicture slug={it.exercise} size={220} />
                <Text style={s.text}>{exercises.get(it.exercise)?.description}</Text>
              </View>
            )}
          </View>
        ))}
        {editing && (adding ? (
          <View style={{ gap: 8, paddingTop: 10 }}>
            <Text style={s.muted}>Tap to add</Text>
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {[...exercises.values()].sort((a, b) => a.name.localeCompare(b.name)).map((e) => (
                <Pressable key={e.slug} style={s.chip} onPress={() => change({ items: [...w.items, fitItem({ exercise: e.slug }, w.mode, e)] })}>
                  <Text style={s.text}>{e.name}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={s.buttonOutline} onPress={() => setAdding(false)}><Text style={s.buttonOutlineText}>Done adding</Text></Pressable>
          </View>
        ) : (
          <Pressable style={[s.buttonOutline, { marginTop: 10 }]} onPress={() => setAdding(true)}>
            <Text style={s.buttonOutlineText}>+ Add exercises</Text>
          </Pressable>
        ))}
      </View>

      {!builtIn && !unsaved && (
        <Pressable onPress={remove} style={{ alignSelf: 'center', padding: 8 }} accessibilityRole="button">
          <Text style={[s.muted, { color: colors.danger }]}>Delete this workout</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
