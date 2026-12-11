import React from 'react';
import { TextProps } from 'react-native';
import { AccessibleText as Text, useInsideAccessibleText } from './AccessibleText';
import { useTheme } from '../context/ThemeContext';
import { typography } from '../data/theme';

interface AppTextProps extends TextProps {
  variant?: keyof typeof typography;
  color?: string;
}

export function AppText({ 
  variant,
  color, 
  style, 
  children, 
  accessibilityRole = 'text',
  ...props 
}: AppTextProps) {
  const { colors } = useTheme();
  const nested = useInsideAccessibleText();

  return (
    <Text 
      allowFontScaling={true}
      accessibilityRole={accessibilityRole}
      style={[
        variant ? typography[variant] : !nested ? typography.bodyMedium : undefined,
        color ? { color } : !nested ? { color: colors.text } : undefined,
        style
      ]} 
      {...props}
    >
      {children}
    </Text>
  );
}
