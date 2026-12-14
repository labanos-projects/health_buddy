import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { importGarminExport, pickGarminExport } from '../../garmin/importGarmin';
import { pickAndImport } from '../../data/exportImport';
import { BusyButton } from '../../components/BusyButton';
import { s } from '../../ui/theme';

export default function GarminScreen() {
  const db = useSQLiteContext();
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const [fileBusy, setFileBusy] = useState<string | null>(null);

  async function onZip() {
    const uri = await pickGarminExport();
    if (!uri) return;
    setZipBusy('Starting…');
    try {
      const r = await importGarminExport(db, uri, setZipBusy);
      Alert.alert(
        'Garmin history imported',
        `${r.from ?? '?'} to ${r.to ?? '?'}:\n` +
          `${r.activities} activities (${r.duplicatesSkipped} already here)\n` +
          `${r.golfRounds} golf rounds\n${r.sleepNights} nights of sleep\n${r.measurements} measurements`,
      );
    } catch (e) {
      Alert.alert('Import failed', String((e as Error).message ?? e));
    } finally {
      setZipBusy(null);
    }
  }

  async function onFile() {
    setFileBusy('Importing…');
    try {
      const r = await pickAndImport(db);
      if (r) Alert.alert('Import done', `${r.added} added, ${r.updated} updated, ${r.skipped} unchanged.`);
    } catch (e) {
      Alert.alert('Import failed', String((e as Error).message ?? e));
    } finally {
      setFileBusy(null);
    }
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.card}>
        <Text style={s.h2}>Full history (Garmin export)</Text>
        <Text style={s.text}>
          Everything Garmin has about you: all activities, golf rounds with scores, sleep, steps, resting heart rate,
          weight and VO2max, as far back as your account goes.
        </Text>
        <Text style={s.muted}>
          How: sign in at garmin.com/account → Data Management → Export Your Data. Garmin emails you a link to a zip file
          (it can take a few days). Save the zip to Files, then pick it here. It's read on this phone only. Importing
          again later is safe: nothing is duplicated.
        </Text>
        <BusyButton title="Import Garmin export (.zip)" busy={zipBusy} onPress={onZip} />
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Latest data (Mac script)</Text>
        <Text style={s.text}>
          The Garmin Personal API script on your Mac writes a file to iCloud Drive → Health Buddy. Pick the newest
          garmin-….json here.
        </Text>
        <BusyButton title="Import file from the Mac script" busy={fileBusy} onPress={onFile} outline />
      </View>

      <Text style={s.muted}>
        New workouts, sleep and steps from Garmin also arrive through Apple Health, if Garmin Connect shares with it.
        Golf rounds only come from the Garmin export.
      </Text>
    </ScrollView>
  );
}
