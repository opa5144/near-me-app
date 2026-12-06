import React, { createContext, useContext, useState } from 'react';
import { useColorScheme } from 'react-native';
import { getThemeColors, lightColors } from '../data/theme';

type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeContextType {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  colors: typeof lightColors;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  setTheme: () => {},
  colors: lightColors,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [theme, setTheme] = useState<ThemeMode>('system');
  const activeColors = getThemeColors(theme, systemScheme);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, colors: activeColors }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);