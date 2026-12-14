import { Alert, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { deleteEverything } from '../../data/repo';
import { exportAndShare, pickAndImport } from '../../data/exportImport';
import { BusyButton } from '../../components/BusyButton';
import { s } from '../../ui/theme';

export default function YourDataScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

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
      if (r) Alert.alert('Import done', `${r.added} added, ${r.updated} updated, ${r.skipped} unchanged.`);
    } catch (e) {
      Alert.alert('Import failed', String((e as Error).message ?? e));
    }
  }

  function onDeleteAll() {
    Alert.alert(
      'Delete all data?',
      'This removes everything stored in Health Buddy on this phone. It cannot be undone. Consider exporting first. ' +
        'Backups in your iCloud Drive are not touched.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: async () => { await deleteEverything(db); router.back(); },
        },
      ],
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.card}>
        <Text style={s.h2}>Your data stays yours</Text>
        <Text style={s.text}>
          Everything is stored on this phone, and in your own iCloud if you turn on backup. Health Buddy has no server
          that sees your health data.
        </Text>
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Take it with you</Text>
        <Text style={s.text}>
          Export everything as one open JSON file. Save it to Files, iCloud Drive or Google Drive, or mail it to
          yourself. You can import it again on any phone.
        </Text>
        <BusyButton title="Export all data" onPress={onExport} />
        <BusyButton title="Import from file" onPress={onImport} outline />
      </View>

      <View style={s.card}>
        <Text style={s.h2}>Delete</Text>
        <BusyButton title="Delete all my data" onPress={onDeleteAll} outline danger />
      </View>
    </ScrollView>
  );
}
