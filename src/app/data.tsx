import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { counts, deleteEverything } from '../data/repo';
import { exportAndShare, pickAndImport } from '../data/exportImport';
import { appleHealthAvailable, getLastSync, syncAppleHealth } from '../health/appleHealth';
import { importGarminExport, pickGarminExport } from '../garmin/importGarmin';
import { colors, s } from '../ui/theme';

export default function MyDataScreen() {
  const db = useSQLiteContext();
  const [c, setC] = useState({ activities: 0, measurements: 0, goals: 0, sleep: 0, golf: 0 });
  const [garminStatus, setGarminStatus] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const healthAvailable = appleHealthAvailable();

  const load = useCallback(async () => {
    setC(await counts(db));
    setLastSync(await getLastSync(db));
  }, [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onSyncHealth() {
    setSyncing(true);
    try {
      const r = await syncAppleHealth(db);
      Alert.alert(
        'Apple Health synced',
        `Since ${r.since}: ${r.workouts} workouts, ${r.sleepNights} nights of sleep, ${r.measurements} measurements.`,
      );
      load();
    } catch (e) {
      Alert.alert('Sync failed', String((e as Error).message ?? e));
    } finally {
      setSyncing(false);
    }
  }

  async function onGarminImport() {
    const uri = await pickGarminExport();
    if (!uri) return;
    setGarminStatus('Starting…');
    try {
      const r = await importGarminExport(db, uri, setGarminStatus);
      Alert.alert(
        'Garmin history imported',
        `${r.from ?? '?'} to ${r.to ?? '?'}:\n` +
          `${r.activities} activities (${r.duplicatesSkipped} already here)\n` +
          `${r.golfRounds} golf rounds\n${r.sleepNights} nights of sleep\n${r.measurements} measurements`,
      );
      load();
    } catch (e) {
      Alert.alert('Import failed', String((e as Error).message ?? e));
    } finally {
      setGarminStatus(null);
    }
  }

  async function onExport() {
    try {
      await exportAndShare(db);
    } catch (e) {
      Alert.alert('Export failed', String((e as Error).message ?? e));
    }
  }

  async function onImport() {
    try {
      const r = await pickAndImport(db);
      if (!r) return;
      Alert.alert('Import done', `${r.added} added, ${r.updated} updated, ${r.skipped} unchanged.`);
      load();
    } catch (e) {
      Alert.alert('Import failed', String((e as Error).message ?? e));
    }
  }

  function onDeleteAll() {
    Alert.alert(
      'Delete all data?',
      'This removes everything stored in Health Buddy on this phone. It cannot be undone. Consider exporting first.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete everything', style: 'destructive', onPress: async () => { await deleteEverything(db); load(); } },
      ],
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.card}>
        <Text style={s.h2}>Your data stays yours</Text>
        <Text style={s.text}>
          Everything you log is stored only on this phone. Health Buddy has no server that sees your
          health data.
        </Text>
        <Text style={s.muted}>
          {c.activities} activities · {c.golf} golf rounds · {c.sleep} nights of sleep · {c.measurements} measurements · {c.goals} goals
        </Text>
      </View>

      {healthAvailable && (
        <View style={s.card}>
          <Text style={s.h2}>Apple Health</Text>
          <Text style={s.text}>
            Read workouts, sleep, weight, resting heart rate and VO2max from Apple Health, including what Garmin
            Connect writes there. Health Buddy only reads, and the data stays on this phone.
          </Text>
          <Text style={s.muted}>
            {lastSync ? `Last sync: ${new Date(lastSync).toLocaleString()}` : 'Not connected yet. The first sync reads the last 2 years.'}
          </Text>
          <Pressable style={[s.button, syncing && { opacity: 0.6 }]} onPress={onSyncHealth} disabled={syncing}>
            {syncing ? <ActivityIndicator color="#fff" /> : (
              <Text style={s.buttonText}>{lastSync ? 'Sync now' : 'Connect Apple Health'}</Text>
            )}
          </Pressable>
        </View>
      )}

      <View style={s.card}>
        <Text style={s.h2}>Garmin history</Text>
        <Text style={s.text}>
          Bring in everything Garmin has about you: all activities, golf rounds with scores, sleep, steps, resting
          heart rate, weight and VO2max, as far back as your account goes.
        </Text>
        <Text style={s.muted}>
          How: sign in at garmin.com/account → Data Management → Export Your Data. Garmin emails you a link to a
          zip file (it can take a few days). Save the zip to Files, then pick it here. It's read on this
          phone only. Importing again later is safe: nothing is duplicated.
        </Text>
        <Pressable style={[s.button, garminStatus != null && { opacity: 0.6 }]} onPress={onGarminImport} disabled={garminStatus != null}>
          {garminStatus != null ? (
            <View style={s.row}><ActivityIndicator color="#fff" /><Text style={s.buttonText}>{garminStatus}</Text></View>
          ) : (
            <Text style={s.buttonText}>Import Garmin export (.zip)</Text>
          )}
        </Pressable>
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Take it with you</Text>
        <Text style={s.text}>
          Export everything as one open JSON file. Save it to Files, iCloud Drive, Google Drive or mail it
          to yourself. You can import it again on any phone.
        </Text>
        <Pressable style={s.button} onPress={onExport}><Text style={s.buttonText}>Export all data</Text></Pressable>
        <Pressable style={s.buttonOutline} onPress={onImport}><Text style={s.buttonOutlineText}>Import from file</Text></Pressable>
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Delete</Text>
        <Pressable style={[s.buttonOutline, { borderColor: colors.danger }]} onPress={onDeleteAll}>
          <Text style={[s.buttonOutlineText, { color: colors.danger }]}>Delete all my data</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
