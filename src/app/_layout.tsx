import { SQLiteProvider } from 'expo-sqlite';
import { Tabs } from 'expo-router/js-tabs';
import { StatusBar } from 'expo-status-bar';
import { DATABASE_NAME, migrate } from '../data/db';
import { colors } from '../ui/theme';

export default function RootLayout() {
  return (
    // All health data lives in this on-device SQLite database. No server involved.
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrate}>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: colors.accent,
          headerStyle: { backgroundColor: colors.bg },
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Log' }} />
        <Tabs.Screen name="trends" options={{ title: 'Trends' }} />
        <Tabs.Screen name="goals" options={{ title: 'Goals' }} />
        <Tabs.Screen name="data" options={{ title: 'My data' }} />
      </Tabs>
    </SQLiteProvider>
  );
}
