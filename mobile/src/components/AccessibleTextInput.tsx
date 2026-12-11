import { forwardRef } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, TextInput as NativeTextInput } from 'react-native';
import type { TextInputProps, TextStyle } from 'react-native';
import { useAccessibility } from '../context/AccessibilityContext';

export type AccessibleTextInput = ComponentRef<typeof NativeTextInput>;

// React Native applies the device's text scale. This adds only the optional
// in-app multiplier, keeping the native ref and ordinary TextInput props.
export const AccessibleTextInput = forwardRef<AccessibleTextInput, TextInputProps>(function AccessibleTextInput(
  { style, allowFontScaling = true, ...props }, ref,
) {
  const { textScale, boldText } = useAccessibility();
  const flattened = StyleSheet.flatten(style) || {};
  const weight = flattened.fontWeight === 'bold' ? 700 : Number(flattened.fontWeight || 400);
  const adjusted: TextStyle = {
    fontSize: (typeof flattened.fontSize === 'number' ? flattened.fontSize : 14) * textScale,
    ...(typeof flattened.lineHeight === 'number' ? { lineHeight: flattened.lineHeight * textScale } : {}),
    ...(boldText ? { fontWeight: String(Math.max(700, Number.isFinite(weight) ? weight : 400)) as TextStyle['fontWeight'] } : {}),
  };
  return <NativeTextInput ref={ref} {...props} allowFontScaling={allowFontScaling} style={[style, adjusted]} />;
});
