import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { handleResponse, rescheduleReminders } from '../notifications/reminders';
import { Tabs } from 'expo-router/js-tabs';
import { StatusBar } from 'expo-status-bar';
import type { ColorValue } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DATABASE_NAME, migrate } from '../data/db';
import { colors } from '../ui/theme';

type IconName = keyof typeof Ionicons.glyphMap;
const icon = (active: IconName, inactive: IconName) =>
  ({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <Ionicons name={focused ? active : inactive} size={size} color={color as string} />
  );

/** Re-plans reminders when the app comes to the front, and handles taps / Yes-No buttons on them. */
function Reminders() {
  const db = useSQLiteContext();
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    rescheduleReminders(db);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') rescheduleReminders(db); });
    return () => sub.remove();
  }, [db]);

  useEffect(() => {
    if (!response) return;
    const key = `${response.notification.request.identifier}:${response.actionIdentifier}`;
    if (handled.current === key) return;
    handled.current = key;
    handleResponse(db, response).then((to) => {
      Notifications.clearLastNotificationResponseAsync();
      router.navigate(to);
    });
  }, [db, response, router]);

  return null;
}

export default function RootLayout() {
  return (
    // All health data lives in this on-device SQLite database. No server involved.
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrate}>
      <StatusBar style="dark" />
      <Reminders />
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.muted,
          headerStyle: { backgroundColor: colors.bg },
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Overview', tabBarIcon: icon('home', 'home-outline') }} />
        <Tabs.Screen name="trends" options={{ title: 'Trends', tabBarIcon: icon('stats-chart', 'stats-chart-outline') }} />
        <Tabs.Screen name="goals" options={{ title: 'Goals', tabBarIcon: icon('flag', 'flag-outline') }} />
        <Tabs.Screen
          name="more"
          options={{
            title: 'More',
            headerShown: false, // the More stack shows its own headers (with back buttons)
            tabBarIcon: icon('ellipsis-horizontal-circle', 'ellipsis-horizontal-circle-outline'),
          }}
        />
      </Tabs>
    </SQLiteProvider>
  );
}
