import { useEffect, useState } from 'react';
import { registerSessionExpiredHandler } from './src/api/client';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';

import { LoginScreen } from './src/screens/auth/LoginScreen';
import { SignupScreen } from './src/screens/auth/SignupScreen';
import { AppNavigator } from './src/navigation/AppNavigator';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AccessibilityProvider, useAccessibility } from './src/context/AccessibilityContext';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// Link names and parameter names match the actual authenticated root stack.
const linkingConfig: any = {
  prefixes: ['https://nearme.com', 'nearme://'], 
  config: {
    screens: {
      MainTabs: '',
      EventDetails: 'event/:eventId',
      RateEvent: 'event/:eventId/rate',
      NotificationInbox: 'notifications',
    }
  }
};


function MainApp() {
  // This controls the login/signup flow versus the authenticated event screens.
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [authRoute, setAuthRoute] = useState<'login' | 'signup'>('login');
  const { colors, isDark } = useTheme();
  const { ready } = useAccessibility();

  // The API client calls this when the server rejects an expired session.
  // Leaving AppNavigator also unmounts its shared event data before another login.
  useEffect(() => registerSessionExpiredHandler(() => {
    setIsLoggedIn(false);
    setAuthRoute('login');
  }), []);

  // Create a custom navigation theme matching your ThemeContext colors
  const navTheme = isDark ? {
    ...DarkTheme,
    colors: { ...DarkTheme.colors, background: colors.background, card: colors.surface, text: colors.text }
  } : {
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, background: colors.background, card: colors.surface, text: colors.text }
  };

  return (
    <NavigationContainer theme={navTheme} linking={linkingConfig}>
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {!ready && <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} accessibilityLabel="Loading accessibility preferences" />
        </View>}
        {ready && (!isLoggedIn ? (
          authRoute === 'login' ? (
            <LoginScreen
              onLogin={() => setIsLoggedIn(true)}
              onNavigateToSignup={() => setAuthRoute('signup')}
            />
          ) : (
            <SignupScreen
              onBackToLogin={() => setAuthRoute('login')}
            />
          )
        ) : (
          <AppNavigator />
        ))}
      </SafeAreaView>
    </NavigationContainer>
  );
}

// Both the authentication screens and event screens read the same theme provider.
export default function App() {
  return (
    <SafeAreaProvider>
      <AccessibilityProvider>
        <ThemeProvider>
          <MainApp />
        </ThemeProvider>
      </AccessibilityProvider>
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
