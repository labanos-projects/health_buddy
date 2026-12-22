import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Application from 'expo-application';
import Ionicons from '@expo/vector-icons/Ionicons';
import { counts } from '../../data/repo';
import { appleHealthAvailable, getLastSync } from '../../health/appleHealth';
import { getBackupSettings } from '../../backup/icloud';
import { getLockSettings, LOCK_AFTER } from '../../lock/lock';
import { formatTime, getReminderSettings } from '../../notifications/reminders';
import { colors, s } from '../../ui/theme';

type IconName = keyof typeof Ionicons.glyphMap;

function Row({ icon, title, sub, href, danger }: { icon: IconName; title: string; sub?: string; href: Href; danger?: boolean }) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push(href)}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
    >
      <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={[s.text, danger && { color: colors.danger }]}>{title}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const Divider = () => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 34 }} />;

const ago = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? `today ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleDateString();
};

export default function MoreScreen() {
  const db = useSQLiteContext();
  const [c, setC] = useState({ activities: 0, measurements: 0, goals: 0, sleep: 0, golf: 0 });
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [reminders, setReminders] = useState<string>('');
  const [lock, setLock] = useState('');
  const [backup, setBackup] = useState<{ enabled: boolean; last: string | null }>({ enabled: false, last: null });

  useFocusEffect(useCallback(() => {
    (async () => {
      setC(await counts(db));
      setLastSync(await getLastSync(db));
      setBackup(await getBackupSettings(db));
      const l = await getLockSettings(db);
      setLock(l.enabled ? `On · locks ${(LOCK_AFTER.find((x) => x.seconds === l.after) ?? LOCK_AFTER[1]).label.toLowerCase()}` : 'Off');
      const r = await getReminderSettings(db);
      setReminders(r.enabled ? `Habit check-ins at ${formatTime(r.time)}` : 'Off');
    })();
  }, [db]));

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={[s.card, { gap: 0, paddingVertical: 4 }]}>
        <Row icon="calendar-outline" title="Your week" sub="How it went, and one thing for this week" href="/more/week" />
        <Divider />
        <Row icon="stats-chart-outline" title="Trends" sub="Sleep and steps over months and years" href="/more/trends" />
        <Divider />
        <Row icon="add-circle-outline" title="Log activity" sub="Add a workout or your weight by hand" href="/more/log" />
        <Divider />
        <Row icon="notifications-outline" title="Reminders" sub={reminders} href="/more/reminders" />
        <Divider />
        <Row icon="lock-closed-outline" title="App lock" sub={lock} href="/more/lock" />
      </View>

      <Text style={[s.muted, { marginTop: 4 }]}>DATA SOURCES</Text>
      <View style={[s.card, { gap: 0, paddingVertical: 4 }]}>
        {appleHealthAvailable() && (
          <>
            <Row icon="heart-outline" title="Apple Health"
              sub={lastSync ? `Last sync ${ago(lastSync)}` : 'Not connected'} href="/more/health" />
            <Divider />
          </>
        )}
        <Row icon="watch-outline" title="Garmin" sub="Import your full history, or the file from the Mac script" href="/more/garmin" />
      </View>

      <Text style={[s.muted, { marginTop: 4 }]}>YOUR DATA</Text>
      <View style={[s.card, { gap: 0, paddingVertical: 4 }]}>
        <Row icon="cloud-upload-outline" title="iCloud backup"
          sub={backup.enabled ? `Daily · last ${ago(backup.last) ?? 'not yet'}` : 'Off'} href="/more/backup" />
        <Divider />
        <Row icon="swap-vertical-outline" title="Export, import & delete" sub="Take your data with you, or remove it" href="/more/data" />
      </View>

      <Text style={s.muted}>
        On this phone: {c.activities.toLocaleString()} activities · {c.golf} golf rounds · {c.sleep.toLocaleString()} nights ·{' '}
        {c.measurements.toLocaleString()} measurements · {c.goals} goals. Stored only on this phone and, if you turn it on,
        in your own iCloud.
      </Text>
      {/* From the installed app itself, so it always matches what TestFlight shows. */}
      <Text style={[s.muted, { textAlign: 'center', marginTop: 8 }]} selectable>
        Health Buddy {Application.nativeApplicationVersion ?? '–'} ({Application.nativeBuildVersion ?? '–'})
      </Text>
    </ScrollView>
  );
}
