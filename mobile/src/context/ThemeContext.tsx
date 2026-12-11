import React, { createContext, useContext, useState } from 'react';
import { useColorScheme } from 'react-native';
import { getThemeColors, lightColors } from '../data/theme';
import type { ThemeColors } from '../data/theme';
import { useAccessibility } from './AccessibilityContext';

type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeContextType {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  colors: ThemeColors;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  setTheme: () => {},
  colors: lightColors,
  isDark: false,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const { highContrast } = useAccessibility();
  const [theme, setTheme] = useState<ThemeMode>('system');
  const activeColors = getThemeColors(theme, systemScheme, highContrast);
  // Keep the saved choice separate from the device-resolved appearance.
  const isDark = theme === 'dark' || (theme === 'system' && systemScheme === 'dark');

  return (
    <ThemeContext.Provider value={{ theme, setTheme, colors: activeColors, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
