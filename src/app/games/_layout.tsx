import { Stack } from 'expo-router';
import { colors } from '../../ui/theme';

/** Puzzles opened from Overview, Goals or a reminder still get the games list behind them. */
export const unstable_settings = { initialRouteName: 'index' };

export default function GamesLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.accent,
        headerTitleStyle: { color: colors.text },
        contentStyle: { backgroundColor: colors.bg },
        headerBackTitle: 'Games',
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Games' }} />
      <Stack.Screen name="sudoku" options={{ title: 'Sudoku' }} />
      <Stack.Screen name="quick-look" options={{ title: 'Quick Look' }} />
    </Stack>
  );
}
