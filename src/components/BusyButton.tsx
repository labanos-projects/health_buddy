import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { colors, s } from '../ui/theme';

/** Primary (filled) or outline button that shows a spinner + status text while busy. */
export function BusyButton({ title, busy, onPress, outline, danger, disabled }: {
  title: string; busy?: string | null; onPress: () => void; outline?: boolean; danger?: boolean; disabled?: boolean;
}) {
  const isBusy = busy != null;
  const base = outline ? s.buttonOutline : s.button;
  const textStyle = outline ? s.buttonOutlineText : s.buttonText;
  return (
    <Pressable
      style={[base, danger && { borderColor: colors.danger }, (isBusy || disabled) && { opacity: 0.6 }]}
      onPress={onPress}
      disabled={isBusy || disabled}
      accessibilityRole="button"
    >
      {isBusy ? (
        <View style={s.row}>
          <ActivityIndicator color={outline ? colors.accent : '#fff'} />
          <Text style={textStyle}>{busy}</Text>
        </View>
      ) : (
        <Text style={[textStyle, danger && { color: colors.danger }]}>{title}</Text>
      )}
    </Pressable>
  );
}
