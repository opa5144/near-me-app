import { useCallback, useContext, useEffect, useRef } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import { useTheme } from '../context/ThemeContext';
import { focusAccessibilityTarget } from '../utils/accessibilityFocus';

export function ScreenHeader({ eyebrow, title, subtitle, autoFocus = true }: {
  eyebrow?: string; title: string; subtitle?: string; autoFocus?: boolean;
}) {
  const { colors } = useTheme();
  const navigation = useContext(NavigationContext);
  const heading = useRef<Text>(null);
  const hasLayout = useRef(false);
  const focusedThisEntry = useRef(false);
  const pendingFocus = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusHeading = useCallback(() => {
    if (!autoFocus || !hasLayout.current || focusedThisEntry.current || (navigation && !navigation.isFocused())) return;
    if (pendingFocus.current) clearTimeout(pendingFocus.current);
    // Wait for the screen's native layout/navigation update. Back navigation
    // gets a fresh heading announcement, while edits and rerenders do not.
    pendingFocus.current = setTimeout(() => {
      pendingFocus.current = null;
      if (!heading.current || focusedThisEntry.current || (navigation && !navigation.isFocused())) return;
      focusedThisEntry.current = true;
      focusAccessibilityTarget(heading.current);
    }, 100);
  }, [autoFocus, navigation]);

  useEffect(() => {
    const unsubscribeFocus = navigation?.addListener('focus', focusHeading);
    const unsubscribeBlur = navigation?.addListener('blur', () => {
      focusedThisEntry.current = false;
      if (pendingFocus.current) clearTimeout(pendingFocus.current);
    });
    focusHeading();
    return () => {
      unsubscribeFocus?.(); unsubscribeBlur?.();
      if (pendingFocus.current) clearTimeout(pendingFocus.current);
    };
  }, [focusHeading, navigation]);

  return (
    <View style={styles.wrap}>
      {eyebrow ? <Text style={[styles.eyebrow, { color: colors.primary }]}>{eyebrow.toUpperCase()}</Text> : null}
      <Text ref={heading} onLayout={() => { hasLayout.current = true; focusHeading(); }}
        accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: colors.muted }]}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 18 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7, marginBottom: 5 },
  title: { fontSize: 28, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 5 },
});
