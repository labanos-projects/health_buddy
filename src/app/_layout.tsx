import { SQLiteProvider } from 'expo-sqlite';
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

export default function RootLayout() {
  return (
    // All health data lives in this on-device SQLite database. No server involved.
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrate}>
      <StatusBar style="dark" />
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
