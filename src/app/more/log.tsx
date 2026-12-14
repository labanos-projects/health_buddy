import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { addActivity, addMeasurement, deleteActivity, listActivities, listMeasurements, today } from '../../data/repo';
import type { Activity, Measurement } from '../../data/schema';
import { dayLabel, originLabel } from '../../ui/format';
import { s } from '../../ui/theme';

const QUICK_TYPES = ['gym', 'running', 'golf', 'walk', 'cycling', 'soccer'];

const num = (v: string) => {
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export default function LogScreen() {
  const db = useSQLiteContext();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [latestWeight, setLatestWeight] = useState<Measurement | null>(null);
  const [type, setType] = useState('gym');
  const [minutes, setMinutes] = useState('');
  const [km, setKm] = useState('');
  const [note, setNote] = useState('');
  const [weight, setWeight] = useState('');

  const load = useCallback(async () => {
    setActivities(await listActivities(db, 30));
    setLatestWeight((await listMeasurements(db, 'weight', 1))[0] ?? null);
  }, [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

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
      <View style={s.card}>
        <Text style={s.h2}>Today's activity</Text>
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
        <Text style={s.muted}>Workouts from your watch arrive by themselves through Apple Health or Garmin.</Text>
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Weight</Text>
        {latestWeight && <Text style={s.muted}>Last: {latestWeight.value} kg on {latestWeight.date}</Text>}
        <View style={s.row}>
          <TextInput style={[s.input, { flex: 1 }]} value={weight} onChangeText={setWeight} placeholder="kg" keyboardType="decimal-pad" />
          <Pressable style={s.buttonOutline} onPress={saveWeight}><Text style={s.buttonOutlineText}>Save</Text></Pressable>
        </View>
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Recent activities</Text>
        {activities.length === 0 && <Text style={s.muted}>Nothing yet.</Text>}
        {activities.map((a) => (
          <Pressable key={a.id} onLongPress={() => confirmDelete(a)}>
            <Text style={s.text}>
              {dayLabel(a.date)} · {a.type}
              {a.durationMin != null ? ` · ${Math.round(a.durationMin)} min` : ''}
              {a.distanceKm != null ? ` · ${a.distanceKm} km` : ''}
              {a.avgHr != null ? ` · ♥ ${a.avgHr}` : ''}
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
