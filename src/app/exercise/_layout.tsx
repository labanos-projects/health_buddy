import { Stack } from 'expo-router';
import { colors } from '../../ui/theme';

export const unstable_settings = { initialRouteName: 'index' };

export default function ExerciseLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.accent,
        headerTitleStyle: { color: colors.text },
        contentStyle: { backgroundColor: colors.bg },
        headerBackTitle: 'Back',
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Exercise' }} />
      <Stack.Screen name="workout" options={{ title: 'Workout' }} />
      <Stack.Screen name="compose" options={{ title: 'Make me a workout' }} />
      {/* No swipe or back button by accident in the middle of a set: the screen has its own End button. */}
      <Stack.Screen name="play" options={{ headerShown: false, gestureEnabled: false }} />
    </Stack>
  );
}
