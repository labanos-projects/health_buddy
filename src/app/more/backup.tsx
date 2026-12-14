import { useCallback, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { backupNow, getBackupSettings, iCloudAvailable, listBackups, restoreBackup, setAutoBackup } from '../../backup/icloud';
import { BusyButton } from '../../components/BusyButton';
import { s } from '../../ui/theme';

export default function BackupScreen() {
  const db = useSQLiteContext();
  const [cloud, setCloud] = useState<boolean | null>(null);
  const [auto, setAuto] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [backups, setBackups] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const b = await getBackupSettings(db);
    setAuto(b.enabled);
    setLast(b.last);
    const ok = await iCloudAvailable();
    setCloud(ok);
    if (ok) {
      try { setBackups(await listBackups()); } catch { setBackups([]); }
    }
  }, [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onBackupNow() {
    setBusy('Backing up…');
    try {
      const r = await backupNow(db);
      Alert.alert('Backed up to iCloud', `${r.file}\n${(r.bytes / 1e6).toFixed(1)} MB`);
      load();
    } catch (e) {
      Alert.alert('Backup failed', String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  }

  async function onToggle(on: boolean) {
    setAuto(on);
    await setAutoBackup(db, on);
    if (on && !last) onBackupNow();
  }

  function onRestore() {
    const file = backups[0];
    if (!file) return;
    Alert.alert('Restore from iCloud?', `Restores ${file}. Data already on this phone is kept; nothing is deleted.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        onPress: async () => {
          setBusy('Restoring…');
          try {
            const r = await restoreBackup(db, file);
            Alert.alert('Restored', `${r.added} added, ${r.updated} updated, ${r.skipped} unchanged.`);
            load();
          } catch (e) {
            Alert.alert('Restore failed', String((e as Error).message ?? e));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  if (cloud === false) {
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <View style={s.card}>
          <Text style={s.text}>
            iCloud isn't available. Check that you're signed in to iCloud and that iCloud Drive is on (Settings → your
            name → iCloud → iCloud Drive).
          </Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.card}>
        <Text style={s.text}>
          A copy of all your data in your own iCloud Drive (Files → iCloud Drive → health-buddy → Backups). Only you can
          see it. On a new phone, restore it here.
        </Text>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.text}>Back up automatically (daily)</Text>
          <Switch value={auto} onValueChange={onToggle} />
        </View>
        <Text style={s.muted}>
          {last ? `Last backup: ${new Date(last).toLocaleString()}` : 'No backup from this phone yet.'}
          {backups.length ? `  ·  ${backups.length} in iCloud, newest ${backups[0].slice(20, 30)}` : ''}
        </Text>
        <BusyButton title="Back up now" busy={busy} onPress={onBackupNow} />
        {backups.length > 0 && <BusyButton title="Restore from latest backup" onPress={onRestore} outline disabled={busy != null} />}
      </View>
      <Text style={s.muted}>The newest 3 backups are kept. A restore only adds and updates; it never deletes.</Text>
    </ScrollView>
  );
}
