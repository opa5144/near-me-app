import { createContext, forwardRef, useContext } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, Text as NativeText } from 'react-native';
import type { TextProps, TextStyle } from 'react-native';
import { useAccessibility } from '../context/AccessibilityContext';

// Nested spans inherit their parent's already-scaled size. Only an explicit
// size on a span is scaled again from that span's own unscaled style.
const InsideText = createContext(false);
export const useInsideAccessibleText = () => useContext(InsideText);
export type AccessibleText = ComponentRef<typeof NativeText>;

export const AccessibleText = forwardRef<AccessibleText, TextProps>(function AccessibleText(
  { style, children, allowFontScaling = true, ...props }, ref,
) {
  const { textScale, boldText } = useAccessibility();
  const nested = useContext(InsideText);
  const flattened = StyleSheet.flatten(style) || {};
  const weight = flattened.fontWeight === 'bold' ? 700 : Number(flattened.fontWeight || 400);
  const adjusted: TextStyle = {
    ...(typeof flattened.fontSize === 'number' ? { fontSize: flattened.fontSize * textScale } : !nested ? { fontSize: 14 * textScale } : {}),
    ...(typeof flattened.lineHeight === 'number' ? { lineHeight: flattened.lineHeight * textScale } : {}),
    ...(boldText && (!nested || flattened.fontWeight !== undefined)
      ? { fontWeight: String(Math.max(700, Number.isFinite(weight) ? weight : 400)) as TextStyle['fontWeight'] } : {}),
  };
  return <NativeText ref={ref} {...props} allowFontScaling={allowFontScaling} style={[style, adjusted]}>
    <InsideText.Provider value>{children}</InsideText.Provider>
  </NativeText>;
});
