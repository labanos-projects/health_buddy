import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ensurePermission, formatTime, getReminderSettings, permissionGranted, setReminderSettings, type ReminderSettings,
} from '../../notifications/reminders';
import { colors, s } from '../../ui/theme';

const STEP = 15; // minutes

export default function RemindersScreen() {
  const db = useSQLiteContext();
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    setSettings(await getReminderSettings(db));
    setAllowed(await permissionGranted());
  }, [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function update(patch: Partial<ReminderSettings>) {
    await setReminderSettings(db, patch);
    load();
  }

  if (!settings) return null;
  const shift = (d: number) => update({ time: (settings.time + d + 24 * 60) % (24 * 60) });

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.card}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.h2}>Habit check-in reminder</Text>
          <Switch value={settings.enabled} onValueChange={(v) => update({ enabled: v })}
            trackColor={{ true: colors.accent }} accessibilityLabel="Reminders on" />
        </View>
        <Text style={s.muted}>
          One reminder a day while a habit is running, only if you haven't answered yet. For habits every few days,
          only on the last day of a round. Planned on this phone: nothing is sent to a server.
        </Text>

        {settings.enabled && (
          <>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={s.text}>Time</Text>
              <View style={[s.row, { gap: 12 }]}>
                <Pressable style={[s.buttonOutline, { paddingVertical: 6, minWidth: 44 }]} onPress={() => shift(-STEP)}
                  accessibilityLabel="Earlier"><Text style={s.buttonOutlineText}>−</Text></Pressable>
                <Text style={{ fontSize: 20, fontWeight: '600', color: colors.text, minWidth: 60, textAlign: 'center' }}>
                  {formatTime(settings.time)}
                </Text>
                <Pressable style={[s.buttonOutline, { paddingVertical: 6, minWidth: 44 }]} onPress={() => shift(STEP)}
                  accessibilityLabel="Later"><Text style={s.buttonOutlineText}>+</Text></Pressable>
              </View>
            </View>

            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.text}>Show habit names</Text>
                <Text style={s.muted}>
                  Off: the lock screen just says "Time for today's check-in". On: it names the habits.
                </Text>
              </View>
              <Switch value={settings.showNames} onValueChange={(v) => update({ showNames: v })}
                trackColor={{ true: colors.accent }} accessibilityLabel="Show habit names" />
            </View>
          </>
        )}
      </View>

      <View style={s.card}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.h2}>Your week, Mondays at 8:00</Text>
          <Switch value={settings.weekly} onValueChange={(v) => update({ weekly: v })}
            trackColor={{ true: colors.accent }} accessibilityLabel="Weekly check-in reminder" />
        </View>
        <Text style={s.muted}>When last week's check-in is ready. Only while you have a goal running.</Text>
      </View>

      {(settings.enabled || settings.weekly) && allowed === false && (
        <View style={s.card}>
          <Text style={s.text}>Notifications are turned off for Health Buddy.</Text>
          <Pressable style={s.button} onPress={async () => { if (!(await ensurePermission())) Linking.openSettings(); load(); }}>
            <Text style={s.buttonText}>Allow notifications</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}
