import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

interface Props {
  categories: string[];
  selected: string[];
  onChange: (categories: string[]) => void;
  disabled?: boolean;
}

// Empty selection means All. Category presses change only this screen's filter;
// persisting a preference remains the responsibility of the preferences screen.
export function CategoryBoxes({ categories, selected, onChange, disabled = false }: Props) {
  const { colors } = useTheme();
  return <View style={styles.boxes}>
    {['All', ...categories].map(category => {
      const checked = category === 'All' ? selected.length === 0 : selected.includes(category);
      return <Pressable key={category} disabled={disabled}
        accessibilityRole="checkbox" accessibilityLabel={category === 'All' ? 'All event categories' : category}
        accessibilityState={{ checked, disabled }}
        onPress={() => onChange(category === 'All' ? [] : checked
          ? selected.filter(value => value !== category) : [...selected, category])}
        style={[styles.box, { backgroundColor: checked ? colors.primary : colors.surface,
          borderColor: checked ? colors.primary : colors.border }, disabled && styles.disabled]}>
        <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={16} color={checked ? '#FFFFFF' : colors.muted} />
        <Text style={[styles.label, { color: checked ? '#FFFFFF' : colors.text }]}>{category}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  boxes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 11,
    paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: 12, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
