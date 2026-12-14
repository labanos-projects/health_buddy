import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { addActivity, addMeasurement, deleteActivity, listActivities, listGolfRounds, listMeasurements, listSleep, today } from '../data/repo';
import type { Activity, GolfRound, Measurement, SleepNight } from '../data/schema';
import { appleHealthAvailable, getLastSync, syncAppleHealth } from '../health/appleHealth';
import { autoBackup } from '../backup/icloud';
import { s } from '../ui/theme';

const QUICK_TYPES = ['gym', 'running', 'golf', 'walk', 'cycling', 'soccer'];

/** Re-sync Apple Health quietly when the app opens, at most this often (only once it has been connected). */
const AUTO_SYNC_MS = 30 * 60_000;

const hm = (min: number | null) => (min == null ? '–' : `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`);
const originLabel = (o?: string | null) => (!o ? '' : o === 'Connect' || o === 'Garmin export' ? ' · Garmin' : ` · ${o}`);

const num = (v: string) => {
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export default function LogScreen() {
  const db = useSQLiteContext();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [latestWeight, setLatestWeight] = useState<Measurement | null>(null);
  const [latestRhr, setLatestRhr] = useState<Measurement | null>(null);
  const [latestVo2, setLatestVo2] = useState<Measurement | null>(null);
  const [lastNight, setLastNight] = useState<SleepNight | null>(null);
  const [golf, setGolf] = useState<GolfRound[]>([]);
  const [steps, setSteps] = useState<Measurement[]>([]);

  const [type, setType] = useState('gym');
  const [minutes, setMinutes] = useState('');
  const [km, setKm] = useState('');
  const [note, setNote] = useState('');
  const [weight, setWeight] = useState('');

  const load = useCallback(async () => {
    setActivities(await listActivities(db, 50));
    setLatestWeight((await listMeasurements(db, 'weight'))[0] ?? null);
    setLatestRhr((await listMeasurements(db, 'resting_hr'))[0] ?? null);
    setLatestVo2((await listMeasurements(db, 'vo2max'))[0] ?? null);
    setLastNight((await listSleep(db, 1))[0] ?? null);
    setGolf(await listGolfRounds(db, 5));
    setSteps(await listMeasurements(db, 'steps', 7));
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
      // Quiet background refresh; the "My data" tab shows errors when syncing by hand.
    }
  }, [db, load]);

  useFocusEffect(useCallback(() => { load(); autoSync(); }, [load, autoSync]));

  async function saveActivity() {
    if (!type.trim()) return;
    await addActivity(db, { date: today(), type, durationMin: num(minutes), distanceKm: num(km), note });
    setMinutes(''); setKm(''); setNote('');
    load();
  }

  async function saveWeight() {
    const v = num(weight);
    if (v == null) return;
    await addMeasurement(db, { date: today(), kind: 'weight', value: v, unit: 'kg' });
    setWeight('');
    load();
  }

  function confirmDelete(a: Activity) {
    Alert.alert('Delete activity?', `${a.type} on ${a.date}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await deleteActivity(db, a.id); load(); } },
    ]);
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {(lastNight || latestRhr || latestVo2 || steps.length > 0) && (
        <View style={s.card}>
          <Text style={s.h2}>Latest</Text>
          {lastNight && (
            <Text style={s.text}>
              Sleep {lastNight.date}: {hm(lastNight.asleepMin)}
              {lastNight.deepMin != null ? `  (deep ${hm(lastNight.deepMin)}, REM ${hm(lastNight.remMin)})` : ''}
            </Text>
          )}
          {steps.length > 0 && (
            <Text style={s.text}>
              Steps {steps[0].date}: {steps[0].value.toLocaleString()}
              {steps.length > 1
                ? `  (7-day avg ${Math.round(steps.reduce((t, m) => t + m.value, 0) / steps.length).toLocaleString()})`
                : ''}
            </Text>
          )}
          {latestRhr && <Text style={s.text}>Resting HR: {latestRhr.value} bpm ({latestRhr.date})</Text>}
          {latestVo2 && <Text style={s.text}>VO2max: {latestVo2.value} ({latestVo2.date})</Text>}
        </View>
      )}

      {golf.length > 0 && (
        <View style={s.card}>
          <Text style={s.h2}>Recent golf</Text>
          {golf.map((g) => (
            <Text key={g.id} style={s.text}>
              {g.date} · {g.course ?? 'Unknown course'} · {g.strokes ?? '–'} strokes
              {g.stableford != null ? ` · ${g.stableford} pts` : ''}
              {g.holes !== 18 ? ` (${g.holes} holes)` : ''}
            </Text>
          ))}
        </View>
      )}

      <View style={s.card}>
        <Text style={s.h2}>Log today's activity</Text>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {QUICK_TYPES.map((t) => (
            <Pressable key={t} onPress={() => setType(t)} style={[s.chip, type === t && s.chipActive]}>
              <Text style={[s.text, type === t && { color: '#fff' }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput style={s.input} value={type} onChangeText={setType} placeholder="Type (e.g. yoga)" autoCapitalize="none" />
        <View style={s.row}>
          <TextInput style={[s.input, { flex: 1 }]} value={minutes} onChangeText={setMinutes} placeholder="Minutes" keyboardType="decimal-pad" />
          <TextInput style={[s.input, { flex: 1 }]} value={km} onChangeText={setKm} placeholder="Km (optional)" keyboardType="decimal-pad" />
        </View>
        <TextInput style={s.input} value={note} onChangeText={setNote} placeholder="Note (optional)" />
        <Pressable style={s.button} onPress={saveActivity}><Text style={s.buttonText}>Save activity</Text></Pressable>
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Weight</Text>
        {latestWeight && (
          <Text style={s.muted}>Last: {latestWeight.value} kg on {latestWeight.date}</Text>
        )}
        <View style={s.row}>
          <TextInput style={[s.input, { flex: 1 }]} value={weight} onChangeText={setWeight} placeholder="kg" keyboardType="decimal-pad" />
          <Pressable style={s.buttonOutline} onPress={saveWeight}><Text style={s.buttonOutlineText}>Save</Text></Pressable>
        </View>
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Recent</Text>
        {activities.length === 0 && <Text style={s.muted}>Nothing logged yet.</Text>}
        {activities.map((a) => (
          <Pressable key={a.id} onLongPress={() => confirmDelete(a)}>
            <Text style={s.text}>
              {a.date} · {a.type}
              {a.durationMin != null ? ` · ${a.durationMin} min` : ''}
              {a.distanceKm != null ? ` · ${a.distanceKm} km` : ''}
              {originLabel(a.origin)}
            </Text>
            {a.note ? <Text style={s.muted}>{a.note}</Text> : null}
          </Pressable>
        ))}
        {activities.length > 0 && <Text style={s.muted}>Long-press an entry to delete it.</Text>}
      </View>
    </ScrollView>
  );
}
