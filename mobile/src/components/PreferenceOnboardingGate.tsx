import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { FieldError } from './FieldError';
import { usePreferences } from '../context/PreferencesContext';
import { useTheme } from '../context/ThemeContext';
import { PreferencesScreen } from '../screens/settings/PreferencesScreen';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const SetupStack = createNativeStackNavigator();

// Completion is stored with the account, including a deliberate Skip. Existing
// accounts have no required flag and continue straight into their usual screens.
export function PreferenceOnboardingGate({ children }: { children: ReactNode }) {
  const { preferences, loading, error, refreshPreferences } = usePreferences();
  const { colors } = useTheme();
  if (!preferences) return <View style={[styles.status, { backgroundColor: colors.background }]}>
    {loading ? <><ActivityIndicator color={colors.primary} /><AppText>Loading your preferences...</AppText></>
      : <><FieldError message={error || 'Your preferences could not be loaded.'} />
        <AppButton title="Retry" onPress={() => void refreshPreferences()} /></>}
  </View>;
  // A real route preserves the settings screen's existing focus/blur safeguards.
  if (preferences.onboarding?.required) return <SetupStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
    <SetupStack.Screen name="PreferenceSetup">{() => <PreferencesScreen onboarding />}</SetupStack.Screen>
  </SetupStack.Navigator>;
  return <>{children}</>;
}

const styles = StyleSheet.create({ status: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 } });
