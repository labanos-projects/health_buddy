import { Stack } from 'expo-router';
import { colors } from '../../ui/theme';

/** Screens opened from another tab still get the More list behind them. */
export const unstable_settings = { initialRouteName: 'index' };

export default function MoreLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.accent,
        headerTitleStyle: { color: colors.text },
        contentStyle: { backgroundColor: colors.bg },
        headerBackTitle: 'More',
      }}
    >
      <Stack.Screen name="index" options={{ title: 'More' }} />
      <Stack.Screen name="week" options={{ title: 'Your week' }} />
      <Stack.Screen name="trends" options={{ title: 'Trends' }} />
      <Stack.Screen name="log" options={{ title: 'Log activity' }} />
      <Stack.Screen name="health" options={{ title: 'Apple Health' }} />
      <Stack.Screen name="garmin" options={{ title: 'Garmin' }} />
      <Stack.Screen name="reminders" options={{ title: 'Reminders' }} />
      <Stack.Screen name="lock" options={{ title: 'App lock' }} />
      <Stack.Screen name="backup" options={{ title: 'iCloud backup' }} />
      <Stack.Screen name="data" options={{ title: 'Your data' }} />
    </Stack>
  );
}
