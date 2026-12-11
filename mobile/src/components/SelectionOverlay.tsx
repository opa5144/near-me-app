import React, { useEffect, useRef } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AccessibleModal as Modal } from './AccessibleModal';
import { AccessibleText as Text } from './AccessibleText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { focusAccessibilityTarget } from '../utils/accessibilityFocus';

type SelectionOverlayProps = {
  visible: boolean;
  title: string;
  onCancel: () => void;
  onDone: () => void;
  doneDisabled?: boolean;
  scrollable?: boolean;
  children: React.ReactNode;
};

// Back, backdrop, and Cancel always discard the current picker draft.
export function SelectionOverlay({ visible, title, onCancel, onDone, doneDisabled = false, scrollable = true, children }: SelectionOverlayProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const heading = useRef<Text>(null);
  useEffect(() => { if (visible) Keyboard.dismiss(); }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}
      onShow={() => focusAccessibilityTarget(heading.current)} statusBarTranslucent navigationBarTranslucent>
      {/* Native modals use a separate window, so keep controls clear of the
          landscape cutout and side navigation bar as the device rotates. */}
      <View style={[styles.backdrop, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessible={false} importantForAccessibility="no" />
        <View accessibilityViewIsModal onAccessibilityEscape={onCancel}
          style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: height - Math.max(insets.top, 16) - 12, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Pressable onPress={onCancel} accessibilityRole="button" style={styles.action}>
              <Text style={[styles.actionText, { color: colors.text }]}>Cancel</Text>
            </Pressable>
            <Text ref={heading} accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
            <Pressable onPress={onDone} disabled={doneDisabled} accessibilityRole="button" accessibilityState={{ disabled: doneDisabled }} style={[styles.action, doneDisabled && styles.disabled]}>
              <Text style={[styles.actionText, { color: colors.primary }]}>Done</Text>
            </Pressable>
          </View>
          {scrollable ? <ScrollView style={styles.scroll} contentContainerStyle={styles.body} nestedScrollEnabled keyboardShouldPersistTaps="handled">{children}</ScrollView>
            : <View style={styles.body}>{children}</View>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.48)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderBottomWidth: 1, minHeight: 58 },
  title: { flex: 1, fontSize: 16, fontWeight: '800', textAlign: 'center', paddingVertical: 12 },
  action: { minHeight: 48, minWidth: 64, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center' },
  actionText: { fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  scroll: { flexShrink: 1 },
  body: { padding: 16 },
});
