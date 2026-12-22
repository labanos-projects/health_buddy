import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getMeta, setMeta } from '../../data/repo';
import { composeWorkout } from '../../workouts/compose';
import { DRAFT, setDraft } from '../../workouts/draft';
import type { WorkoutMode } from '../../workouts/model';
import { BusyButton } from '../../components/BusyButton';
import { colors, s } from '../../ui/theme';

const EXAMPLES: Record<WorkoutMode, string[]> = {
  timed: ['10 min HIIT before work', '15 min core, no jumping', '20 min yoga after golf'],
  sets: ['Legs, 3 x 10', 'Push-ups and core, 20 minutes', 'Whole body for a hotel room'],
};
/** Set once the user has agreed that the request goes to our server and Google */
const CONSENT = 'compose.consent';

export default function ComposeScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [mode, setMode] = useState<WorkoutMode>('timed');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gone = useRef(false);

  useEffect(() => { getMeta(db, CONSENT).then((v) => setAllowed(v === '1')); }, [db]);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);

  async function make() {
    if (!prompt.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const w = await composeWorkout(db, prompt.trim(), mode);
      if (gone.current) return;
      setDraft(w);
      router.replace({ pathname: '/exercise/workout', params: { id: DRAFT } });
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  if (allowed == null) return <View style={s.screen} />;
  if (!allowed) {
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <View style={s.card}>
          <Text style={s.h2}>This one needs the internet</Text>
          <Text style={s.text}>
            What you write goes to our server, which passes it to Google's Gemini to put the workout together. We don't
            store it; Google handles it under its own terms.
          </Text>
          <Text style={s.text}>
            Nothing else leaves the phone: no goals, no health data, no name. So leave out anything private, such as an illness.
          </Text>
          <Pressable style={s.button} onPress={async () => { await setMeta(db, CONSENT, '1'); setAllowed(true); }}>
            <Text style={s.buttonText}>That's fine</Text>
          </Pressable>
          <Pressable style={s.buttonOutline} onPress={() => router.back()}><Text style={s.buttonOutlineText}>No thanks</Text></Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <View style={s.card}>
        <Text style={s.text}>What do you feel like?</Text>
        <View style={s.row}>
          {(['timed', 'sets'] as const).map((m) => (
            <Pressable key={m} onPress={() => setMode(m)} disabled={busy} style={[s.chip, mode === m && s.chipActive]}>
              <Text style={[s.text, mode === m && { color: '#fff' }]}>{m === 'timed' ? 'On the clock' : 'Sets and reps'}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput style={[s.input, { minHeight: 80, textAlignVertical: 'top' }]} multiline maxLength={400} editable={!busy}
          value={prompt} onChangeText={setPrompt} placeholder={`e.g. ${EXAMPLES[mode][0]}`} />
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {EXAMPLES[mode].map((x) => (
            <Pressable key={x} onPress={() => setPrompt(x)} disabled={busy} style={s.chip}><Text style={s.text}>{x}</Text></Pressable>
          ))}
        </View>
        <BusyButton title="Make it" busy={busy ? 'Putting it together…' : null} disabled={!prompt.trim()} onPress={make} />
        {error && <Text style={[s.text, { color: colors.danger }]}>{error}</Text>}
        <Text style={s.muted}>Only this text is sent, to our server and Google. Check the result: it's a suggestion, not a trainer.</Text>
      </View>
    </ScrollView>
  );
}
