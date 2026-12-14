import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { addGoal, listGoals, setGoalStatus } from '../data/repo';
import type { Goal } from '../data/schema';
import { colors, s } from '../ui/theme';

export default function GoalsScreen() {
  const db = useSQLiteContext();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [targetDate, setTargetDate] = useState('');

  const load = useCallback(async () => setGoals(await listGoals(db)), [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function save() {
    if (!title.trim()) return;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(targetDate.trim()) ? targetDate.trim() : null;
    await addGoal(db, { title, why, targetDate: date });
    setTitle(''); setWhy(''); setTargetDate('');
    load();
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <View style={s.card}>
        <Text style={s.h2}>New goal</Text>
        <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder="e.g. Gym twice a week until summer" />
        <TextInput style={s.input} value={why} onChangeText={setWhy} placeholder="Why does it matter? (optional)" />
        <TextInput style={s.input} value={targetDate} onChangeText={setTargetDate} placeholder="Target date YYYY-MM-DD (optional)" autoCapitalize="none" />
        <Pressable style={s.button} onPress={save}><Text style={s.buttonText}>Add goal</Text></Pressable>
      </View>

      {goals.map((g) => (
        <View key={g.id} style={[s.card, g.status !== 'active' && { opacity: 0.55 }]}>
          <Text style={s.h2}>{g.title}</Text>
          {g.why ? <Text style={s.text}>{g.why}</Text> : null}
          <Text style={s.muted}>
            {g.status === 'active' ? 'Active' : g.status === 'done' ? 'Done ✓' : 'Dropped'}
            {g.targetDate ? ` · target ${g.targetDate}` : ''}
          </Text>
          {g.status === 'active' ? (
            <View style={s.row}>
              <Pressable style={s.buttonOutline} onPress={async () => { await setGoalStatus(db, g.id, 'done'); load(); }}>
                <Text style={s.buttonOutlineText}>Mark done</Text>
              </Pressable>
              <Pressable onPress={async () => { await setGoalStatus(db, g.id, 'dropped'); load(); }}>
                <Text style={[s.muted, { color: colors.danger }]}>Drop</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={async () => { await setGoalStatus(db, g.id, 'active'); load(); }}>
              <Text style={[s.muted, { color: colors.accent }]}>Reactivate</Text>
            </Pressable>
          )}
        </View>
      ))}
    </ScrollView>
  );
}
