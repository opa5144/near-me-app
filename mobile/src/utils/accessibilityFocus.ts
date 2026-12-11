import { AccessibilityInfo, findNodeHandle } from 'react-native';

// Called after native layout/onShow, never during typing or ordinary rerenders.
// Sighted keyboard users keep their current focus when a screen reader is off.
export function focusAccessibilityTarget(target: Parameters<typeof findNodeHandle>[0]) {
  if (!target) return;
  void AccessibilityInfo.isScreenReaderEnabled().then(enabled => {
    if (!enabled) return;
    const tag = findNodeHandle(target);
    if (typeof tag === 'number') AccessibilityInfo.setAccessibilityFocus(tag);
  }).catch(() => { /* Native accessibility support varies by platform. */ });
}
