import { Pressable, StyleSheet } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle, TextStyle } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import { useTheme } from '../context/ThemeContext';

type Props = Pick<PressableProps, 'accessibilityLabel' | 'accessibilityHint' | 'accessibilityState' | 'testID'> & {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
  busy?: boolean;
  alignment?: 'center' | 'left';
  minHeight?: number;
};

export function AppButton({ title, onPress, variant = 'primary', style, textStyle, disabled = false, busy = false,
  alignment = 'center', minHeight = 48, accessibilityLabel, accessibilityHint, accessibilityState, testID }: Props) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ ...accessibilityState, disabled: disabled || busy, busy }}
      testID={testID}
      disabled={disabled || busy}
      onPress={onPress}
      style={[
        styles.button,
        { minHeight: Math.max(48, minHeight), alignItems: alignment === 'left' ? 'flex-start' : 'center' },
        variant === 'primary'
          ? { backgroundColor: colors.primary }
          : variant === 'secondary'
          ? { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.controlBorder }
          : { backgroundColor: 'transparent' },
        (disabled || busy) && styles.disabled,
        style,
      ]}
    >
      <Text style={[styles.text, { color: variant === 'primary' ? colors.onPrimary : colors.primary }, textStyle]}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: 14, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 12 },
  text: { fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
