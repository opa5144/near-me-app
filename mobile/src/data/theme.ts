import type { ColorSchemeName } from 'react-native';

export type ThemeColors = {
  background: string;
  surface: string;
  primary: string;
  onPrimary: string;
  primaryLight: string;
  text: string;
  muted: string;
  border: string;
  controlBorder: string;
  error: string;
  success: string;
  pink: string;
  green: string;
};

// Text and control colors are paired with their backgrounds. In particular,
// a light purple button in dark mode needs dark text rather than white text.
export const lightColors: ThemeColors = {
  background: '#FAF7FC',
  surface: '#FFFFFF',
  primary: '#6549EF',
  onPrimary: '#FFFFFF',
  primaryLight: '#EEE9FF',
  text: '#211D2B',
  muted: '#706A7C',
  border: '#EEEAF2',
  controlBorder: '#82798F',
  error: '#B00020',
  success: '#176534',
  pink: '#FCE8F0',
  green: '#E7F7EC',
};

export const darkColors: ThemeColors = {
  background: '#120F1A',
  surface: '#1E192B',
  primary: '#8F78FF',
  onPrimary: '#120F1A',
  primaryLight: '#2C224B',
  text: '#F3F0F8',
  muted: '#A59DB5',
  border: '#2F293E',
  controlBorder: '#81768F',
  error: '#FFB4AB',
  success: '#7AF0AC',
  pink: '#3B1E2B',
  green: '#1A3326',
};

export const highContrastLightColors: ThemeColors = {
  background: '#FFFFFF',
  surface: '#FFFFFF',
  primary: '#3512AB',
  onPrimary: '#FFFFFF',
  primaryLight: '#EEE7FF',
  text: '#000000',
  muted: '#3D3748',
  border: '#211D2B',
  controlBorder: '#211D2B',
  error: '#9B001C',
  success: '#075423',
  pink: '#FFE9F0',
  green: '#E5FAEB',
};

export const highContrastDarkColors: ThemeColors = {
  background: '#000000',
  surface: '#101010',
  primary: '#CEBFFF',
  onPrimary: '#130B29',
  primaryLight: '#271B43',
  text: '#FFFFFF',
  muted: '#E0D9EF',
  border: '#C9BFDA',
  controlBorder: '#C9BFDA',
  error: '#FFB4AB',
  success: '#A3FFC2',
  pink: '#361424',
  green: '#0A301A',
};

export const colors = lightColors;

// Get colors based on theme selection and optional system color scheme
export const getThemeColors = (
  mode: 'light' | 'dark' | 'system',
  systemScheme?: ColorSchemeName | null,
  highContrast = false,
): ThemeColors => {
  const isDark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');
  if (highContrast) return isDark ? highContrastDarkColors : highContrastLightColors;
  return isDark ? darkColors : lightColors;
};

// Global Typography
export const typography = {
  headerLarge: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700' as const,
  },
  headerMedium: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600' as const,
  },
  bodyLarge: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400' as const,
  },
  bodyMedium: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400' as const,
  },
} as const;
