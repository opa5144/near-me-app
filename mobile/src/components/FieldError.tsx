import { StyleSheet } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import { useTheme } from '../context/ThemeContext';

// Keep field-specific feedback immediately below its control across all forms.
export function FieldError({ message, nativeID }: { message?: string | null; nativeID?: string }) {
  const { colors } = useTheme();
  if (!message) return null;
  return <Text nativeID={nativeID} accessibilityRole="alert" accessibilityLiveRegion="polite"
    style={[styles.error, { color: colors.error }]}>{message}</Text>;
}

const styles = StyleSheet.create({ error: { fontSize: 12, lineHeight: 17, marginTop: 6 } });
