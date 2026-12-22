import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  authenticate, getLockSettings, LOCK_AFTER, phoneIsSecured, setLockSettings, unlockName, type LockSettings,
} from '../../lock/lock';
import { colors, s } from '../../ui/theme';

export default function LockScreen() {
  const db = useSQLiteContext();
  const [settings, setSettings] = useState<LockSettings | null>(null);
  const [name, setName] = useState('Face ID');
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    getLockSettings(db).then(setSettings);
    unlockName().then(setName).catch(() => {});
  }, [db]));

  async function toggle(on: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (on && !(await phoneIsSecured())) {
        Alert.alert('Set a passcode first', 'The lock uses your phone\'s own passcode, Face ID or Touch ID. Turn one on in the phone\'s Settings.');
        return;
      }
      // Both ways: turning it on proves it works, and only the owner can turn it off.
      if (!(await authenticate(on ? 'Turn on the app lock' : 'Turn off the app lock'))) return;
      setSettings(await setLockSettings(db, { enabled: on }));
    } catch {
      Alert.alert('That didn\'t work', 'The phone could not check who you are. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!settings) return <View style={s.screen} />;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.card}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.h2, { flex: 1 }]}>Lock Health Buddy</Text>
          <Switch value={settings.enabled} onValueChange={toggle} disabled={busy} trackColor={{ true: colors.accent }}
            accessibilityLabel="Lock Health Buddy" />
        </View>
        <Text style={s.text}>
          Open the app with {name}. No account and no extra password: your phone does the checking, and nothing is sent anywhere.
        </Text>
        {settings.enabled && (
          <>
            <Text style={s.muted}>Lock when you leave the app</Text>
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {LOCK_AFTER.map((o) => (
                <Pressable key={o.seconds} onPress={async () => setSettings(await setLockSettings(db, { after: o.seconds }))}
                  accessibilityRole="button" accessibilityState={{ selected: settings.after === o.seconds }}
                  style={[s.chip, settings.after === o.seconds && s.chipActive]}>
                  <Text style={[s.text, settings.after === o.seconds && { color: '#fff' }]}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </View>
      <Text style={s.muted}>
        The lock keeps others from looking when your phone is unlocked. Files you export and backups in your iCloud Drive
        are not locked by it; they are protected by your Apple account.
      </Text>
    </ScrollView>
  );
}
