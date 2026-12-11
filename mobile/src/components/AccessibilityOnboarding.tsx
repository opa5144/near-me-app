import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { FieldError } from './FieldError';
import { ScreenHeader } from './ScreenHeader';
import { useTheme } from '../context/ThemeContext';
import { AccessibilityScreen } from '../screens/settings/AccessibilityScreen';

type Props = { accountId: string; onComplete: () => void };

// This prompt is part of successful signup, not every login. Completion belongs
// to this account; visual preferences themselves belong to this device.
export function AccessibilityOnboarding({ accountId, onComplete }: Props) {
  const { colors } = useTheme();
  const [page, setPage] = useState<'loading' | 'prompt' | 'setup'>('loading');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  const key = `@nearme/accessibility-onboarding/v1/${accountId}`;

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(key).then(value => {
      if (!active) return;
      if (value === 'completed') complete.current();
      else setPage('prompt');
    }).catch(() => { if (active) setPage('prompt'); });
    return () => { active = false; };
  }, [key]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving && page === 'setup') setPage('prompt');
      // Signup has succeeded: don't expose the old editable signup form again.
      return true;
    });
    return () => back.remove();
  }, [page, saving]);

  async function finish() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true); setError(null);
    try {
      await AsyncStorage.setItem(key, 'completed');
      complete.current();
    } catch {
      setError('Could not save setup completion on this device. Please try Continue again.');
    } finally {
      inFlight.current = false; setSaving(false);
    }
  }

  if (page === 'loading') return <View style={[styles.loading, { backgroundColor: colors.background }]}>
    <ActivityIndicator color={colors.primary} accessibilityLabel="Loading accessibility setup" />
  </View>;

  if (page === 'setup') return <View style={[styles.fill, { backgroundColor: colors.background }]}>
    <AccessibilityScreen onboarding onBack={() => { if (!saving) setPage('prompt'); }}
      onDone={() => { void finish(); }} />
    <View style={styles.feedback}><FieldError message={error} />
      {error && <AppButton title="Continue to login without saving setup completion" variant="quiet"
        onPress={onComplete} disabled={saving} />}
      {saving && <AppText accessibilityLiveRegion="polite">Saving setup...</AppText>}
    </View>
  </View>;

  return <ScrollView contentContainerStyle={[styles.prompt, { backgroundColor: colors.background }]}>
    <ScreenHeader title="Make Near Me work for you" subtitle="Your account is ready. Would you like to adjust accessibility settings?" />
    <AppText style={[styles.description, { color: colors.muted }]}>
      Choose a text size, bold text, higher contrast, or reduced motion. You can change these anytime in Settings, under Accessibility.
    </AppText>
    <AppButton title="Yes, set up accessibility" disabled={saving} onPress={() => setPage('setup')}
      accessibilityHint="Opens accessibility controls before returning to login." />
    <AppButton title={saving ? 'Saving...' : 'Not now, continue to login'} variant="secondary"
      disabled={saving} onPress={() => { void finish(); }} />
    <FieldError message={error} />
    {error && <AppButton title="Continue to login without saving setup completion" variant="quiet"
      onPress={onComplete} disabled={saving} />}
  </ScrollView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  prompt: { flexGrow: 1, padding: 20, justifyContent: 'center', gap: 16 },
  description: { marginBottom: 12 }, feedback: { paddingHorizontal: 16 },
});
