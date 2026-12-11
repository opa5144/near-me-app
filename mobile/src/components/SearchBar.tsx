
import { StyleSheet, View } from 'react-native';
import { AccessibleTextInput as TextInput } from './AccessibleTextInput';
import { useTheme } from '../context/ThemeContext';

type SearchBarProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  editable?: boolean;
};

export function SearchBar({ value, onChangeText, placeholder = 'Search events...', editable = true,
  accessibilityLabel = 'Search events and stores' }: SearchBarProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.controlBorder }]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Enter words to filter the search results."
        accessibilityState={{ disabled: !editable }}
        placeholderTextColor={colors.muted}
        style={[styles.input, { color: colors.text }]}
        editable={editable}
        returnKeyType="search"
        autoCorrect={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { minHeight: 48, borderRadius: 14, borderWidth: 1, justifyContent: 'center', marginBottom: 14 },
  input: { paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
});
