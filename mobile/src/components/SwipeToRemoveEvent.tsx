import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useAccessibility } from '../context/AccessibilityContext';

type Props = {
  children: ReactNode;
  onRemove: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
};

const REMOVE_DISTANCE = 72;

// Horizontal intent is required before taking a gesture from the event card or
// the vertical list. An explicit button gives keyboard/screen-reader users the
// same draft-only removal action without depending on a swipe.
export function SwipeToRemoveEvent({ children, onRemove, disabled = false, accessibilityLabel }: Props) {
  const { colors } = useTheme();
  const { reduceMotion } = useAccessibility();
  const offset = useRef(new Animated.Value(0)).current;
  const values = useRef({ disabled, onRemove, reduceMotion });
  values.current = { disabled, onRemove, reduceMotion };
  const [dragging, setDragging] = useState(false);
  const removing = useRef(false);
  const mounted = useRef(true);

  const reset = () => {
    offset.stopAnimation();
    if (values.current.reduceMotion) offset.setValue(0);
    else Animated.spring(offset, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
  };
  const remove = () => {
    if (values.current.disabled || removing.current) { reset(); return; }
    removing.current = true;
    // The parent removes the keyed draft row. No registration state is changed.
    values.current.onRemove();
  };

  const gesture = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, state) => !values.current.disabled && state.dx < -12 && Math.abs(state.dx) > Math.abs(state.dy) * 1.5,
    onPanResponderGrant: () => { setDragging(true); offset.stopAnimation(); },
    onPanResponderMove: (_, state) => offset.setValue(Math.max(-110, Math.min(0, state.dx))),
    onPanResponderRelease: (_, state) => {
      setDragging(false);
      if (state.dx <= -REMOVE_DISTANCE && !values.current.disabled) remove();
      else reset();
    },
    onPanResponderTerminate: () => { setDragging(false); reset(); },
    onPanResponderTerminationRequest: () => true,
  })).current;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; offset.stopAnimation(); };
  }, [offset]);
  useEffect(() => { if (disabled && mounted.current) { setDragging(false); reset(); } }, [disabled]);
  useEffect(() => { if (reduceMotion) { offset.stopAnimation(); offset.setValue(0); } }, [reduceMotion, offset]);

  return <View style={[styles.row, { backgroundColor: colors.background }]}>
    <View style={styles.behind} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
      <Text style={styles.swipeText}>Remove</Text>
    </View>
    <Animated.View {...gesture.panHandlers} style={[styles.content, { backgroundColor: colors.background, transform: [{ translateX: offset }] }]}>
      <View pointerEvents={dragging ? 'none' : 'auto'}>{children}</View>
    </Animated.View>
    <Pressable onPress={remove} disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }} style={[styles.removeButton, disabled && styles.disabled]}>
      <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
      <Text style={styles.removeText}>Remove</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  row: { position: 'relative', overflow: 'hidden', borderRadius: 14, flexDirection: 'row', gap: 6 },
  content: { flex: 1, minWidth: 0 },
  behind: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 50,
    backgroundColor: '#B42318', alignItems: 'flex-end', justifyContent: 'center', paddingRight: 16, gap: 4, borderRadius: 14 },
  swipeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  removeButton: { minHeight: 48, minWidth: 48, maxWidth: '35%', paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 10, backgroundColor: '#B42318' },
  removeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
