import { useCallback, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { appleHealthAvailable, getLastSync, syncAppleHealth } from '../../health/appleHealth';
import { BusyButton } from '../../components/BusyButton';
import { s } from '../../ui/theme';

export default function AppleHealthScreen() {
  const db = useSQLiteContext();
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => setLastSync(await getLastSync(db)), [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onSync() {
    setBusy('Syncing…');
    try {
      const r = await syncAppleHealth(db);
      Alert.alert(
        'Apple Health synced',
        `Since ${r.since}: ${r.workouts} workouts, ${r.sleepNights} nights of sleep, ${r.stepDays} days of steps, ${r.measurements} measurements.`,
      );
      load();
    } catch (e) {
      Alert.alert('Sync failed', String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  }

  if (!appleHealthAvailable()) {
    return <View style={[s.screen, s.content]}><Text style={s.text}>Apple Health isn't available on this device.</Text></View>;
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.card}>
        <Text style={s.text}>
          Health Buddy reads workouts (with average heart rate), sleep, steps, weight, resting heart rate and VO2max from
          Apple Health, including what Garmin Connect or an Apple Watch writes there. It only reads, and the data stays on this
          phone.
        </Text>
        <Text style={s.muted}>
          {lastSync
            ? `Last sync: ${new Date(lastSync).toLocaleString()}. The app also syncs by itself when you open it (at most every 30 minutes).`
            : 'Not connected yet. The first sync reads the last 2 years.'}
        </Text>
        <BusyButton title={lastSync ? 'Sync now' : 'Connect Apple Health'} busy={busy} onPress={onSync} />
      </View>
      <Text style={s.muted}>
        To change what Health Buddy may read: Settings → Health → Data Access & Devices → Health Buddy.
      </Text>
    </ScrollView>
  );
}
