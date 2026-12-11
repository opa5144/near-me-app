import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { FieldError } from '../../components/FieldError';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useAccessibility } from '../../context/AccessibilityContext';
import { useTheme } from '../../context/ThemeContext';

type Props = { onBack?: () => void; onboarding?: boolean; onDone?: () => void };

const textOptions = [
  { id: 'default', label: 'Default', description: '100%' },
  { id: 'large', label: 'Large', description: '125%' },
  { id: 'extraLarge', label: 'Extra large', description: '150%' },
] as const;

// This screen is reused during signup and from Settings. Changes apply immediately
// across the app and are stored locally, independently of the signed-in account.
export function AccessibilityScreen({ onBack, onboarding = false, onDone }: Props) {
  const { colors } = useTheme();
  const { ready, preferences, storageError, saving, systemBoldText, systemReduceMotion,
    updatePreferences, resetPreferences, retryStorage } = useAccessibility();
  const [retrying, setRetrying] = useState(false);

  return <ScrollView style={{ backgroundColor: colors.background }}
    contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    {onBack && <AppButton title={onboarding ? 'Back' : 'Back to Settings'} variant="quiet"
      alignment="left" onPress={onBack} style={styles.back} />}
    <ScreenHeader title="Accessibility" subtitle={onboarding
      ? 'Choose what helps you use Near Me. You can change these options in Settings anytime.'
      : 'Adjust reading and motion preferences on this device.'} />

    {!ready && <View style={styles.loading}>
      <ActivityIndicator color={colors.primary} />
      <AppText accessibilityLiveRegion="polite">Loading your preferences...</AppText>
    </View>}

    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText accessibilityRole="header" style={styles.heading}>Text size</AppText>
      <AppText color={colors.muted}>Adds to your device's text size. System text scaling remains enabled.</AppText>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="App text size">
        {textOptions.map(option => {
          const selected = option.id === preferences.textSize;
          return <Pressable key={option.id} accessibilityRole="radio"
            accessibilityLabel={`${option.label}, ${option.description}`} accessibilityState={{ checked: selected, disabled: !ready }}
            disabled={!ready} onPress={() => void updatePreferences({ textSize: option.id })}
            style={[styles.option, { borderColor: selected ? colors.primary : colors.controlBorder,
              backgroundColor: selected ? colors.primaryLight : colors.surface }]}>
            <AppText color={selected ? colors.primary : colors.text} style={styles.optionTitle}>{option.label}</AppText>
            <AppText color={colors.muted}>{option.description}{selected ? ' · Selected' : ''}</AppText>
          </Pressable>;
        })}
      </View>
    </View>

    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.switchRow}>
        <View style={styles.switchCopy}>
          <AppText style={styles.heading}>Bold text</AppText>
          <AppText color={colors.muted}>Give text a heavier weight throughout the app.</AppText>
        </View>
        <Switch accessibilityLabel="Bold text" accessibilityHint="Makes app text heavier."
          accessibilityState={{ checked: preferences.boldText, disabled: !ready }}
          value={preferences.boldText} disabled={!ready}
          onValueChange={boldText => void updatePreferences({ boldText })}
          trackColor={{ false: colors.controlBorder, true: colors.primary }}
          thumbColor={preferences.boldText ? colors.onPrimary : colors.surface} />
      </View>
      {systemBoldText && <AppText color={colors.muted} style={styles.note}>Your device's Bold Text setting is also active.</AppText>}
    </View>

    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.switchRow}>
        <View style={styles.switchCopy}>
          <AppText style={styles.heading}>High contrast</AppText>
          <AppText color={colors.muted}>Increase the contrast of text, controls, and borders in your selected theme.</AppText>
        </View>
        <Switch accessibilityLabel="High contrast" accessibilityHint="Increases contrast throughout the app."
          accessibilityState={{ checked: preferences.highContrast, disabled: !ready }}
          value={preferences.highContrast} disabled={!ready}
          onValueChange={highContrast => void updatePreferences({ highContrast })}
          trackColor={{ false: colors.controlBorder, true: colors.primary }}
          thumbColor={preferences.highContrast ? colors.onPrimary : colors.surface} />
      </View>
    </View>

    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText accessibilityRole="header" style={styles.heading}>Motion</AppText>
      <AppText color={colors.muted}>Reduce transitions and decorative animations. All actions remain available.</AppText>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Motion preference">
        {([{ id: 'system', label: 'Follow device setting' }, { id: 'reduce', label: 'Reduce motion' }] as const).map(option => {
          const selected = preferences.motion === option.id;
          return <Pressable key={option.id} accessibilityRole="radio" accessibilityLabel={option.label}
            accessibilityState={{ checked: selected, disabled: !ready }} disabled={!ready}
            onPress={() => void updatePreferences({ motion: option.id })}
            style={[styles.option, { borderColor: selected ? colors.primary : colors.controlBorder,
              backgroundColor: selected ? colors.primaryLight : colors.surface }]}>
            <AppText color={selected ? colors.primary : colors.text} style={styles.optionTitle}>
              {option.label}{selected ? ' · Selected' : ''}
            </AppText>
          </Pressable>;
        })}
      </View>
      {systemReduceMotion && <AppText color={colors.muted} style={styles.note}>Your device requests reduced motion, so it stays enabled.</AppText>}
    </View>

    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText accessibilityRole="header" style={styles.heading}>Live preview</AppText>
      <AppText variant="headerMedium">Find your next experience</AppText>
      <AppText>Explore events near you, read their details, and choose what you want to attend.</AppText>
      <AppText color={colors.muted}>These preferences apply to login, forms, navigation, and event pages too.</AppText>
    </View>

    <AppText color={colors.muted}>Screen reader labels and device text scaling are always available. Turn TalkBack or VoiceOver on in your device's accessibility settings.</AppText>
    <AppButton title="Reset accessibility preferences" variant="secondary" disabled={!ready || saving}
      onPress={() => void resetPreferences()} />
    {storageError && <View>
      <FieldError message={storageError} />
      <AppButton title={retrying ? 'Retrying...' : 'Retry preferences'} variant="quiet" disabled={retrying}
        onPress={() => {
          setRetrying(true);
          void retryStorage().finally(() => setRetrying(false));
        }} />
    </View>}
    <AppText color={colors.muted} accessibilityLiveRegion="polite">
      {!ready ? 'Loading saved preferences...' : saving ? 'Saving preferences...' : storageError ? 'Changes may not be available when you reopen the app.' : 'Preferences are saved on this device.'}
    </AppText>
    {onboarding && onDone && <AppButton title="Continue to login" onPress={onDone} disabled={!ready || saving} />}
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, flexGrow: 1, gap: 14 },
  back: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  section: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  heading: { fontSize: 17, fontWeight: '700' },
  options: { gap: 8 },
  option: { borderWidth: 2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, minHeight: 48, justifyContent: 'center', gap: 3 },
  optionTitle: { fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchCopy: { flex: 1, gap: 6 },
  note: { marginTop: 4 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
