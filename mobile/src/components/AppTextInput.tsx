import {forwardRef, useId, useState} from 'react';
import {
    Pressable,
    StyleSheet,
    useWindowDimensions,
    View
} from 'react-native';
import type {TextInputProps} from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import { AccessibleTextInput as TextInput } from './AccessibleTextInput';
import { useTheme } from '../context/ThemeContext';
import { useAccessibility } from '../context/AccessibilityContext';
import { FieldError } from './FieldError';

type AppTextInputProps = Omit< 
    TextInputProps,
    'secureTextEntry' | 'multiline'
    > & {
        label: string;
        isPassword?: boolean; 
        error?: string;
};


export const AppTextInput = forwardRef<TextInput, AppTextInputProps>(function AppTextInput({
    label, // Label for the input field
    isPassword = false,
    error,
    style, // Allow custom styles to be passed in
    accessibilityLabel,
    accessibilityHint,
    accessibilityLabelledBy,
    accessibilityState,
    ...inputProps
}, ref) {
    const { colors } = useTheme();
    const { fontScale } = useWindowDimensions();
    const { textScale } = useAccessibility();
    const expandedPassword = isPassword && fontScale * textScale > 1.6;
    const fieldId = `field-${useId().replace(/[^A-Za-z0-9-]/g, '')}`;
    const [showPassword, setShowPassword] = useState(false); // State to toggle password visibility

    return (
        <View style={styles.container}>
            <View style={styles.labelRow}>
                <Text nativeID={`${fieldId}-label`} style={[styles.label, { color: colors.text }]}>{label}</Text>
            </View>
            
            <View style={[styles.field, { backgroundColor: colors.surface, borderColor: error ? colors.error : colors.controlBorder },
                expandedPassword && { flexDirection: 'column', alignItems: 'stretch' }]}>
                <TextInput 
                    ref={ref}
                    placeholder={label}
                    placeholderTextColor={colors.muted}
                    accessibilityLabel={accessibilityLabel || label}
                    accessibilityLabelledBy={accessibilityLabelledBy || `${fieldId}-label`}
                    accessibilityHint={[accessibilityHint, error ? `Error: ${error}` : undefined].filter(Boolean).join('. ') || undefined}
                    accessibilityState={{ ...accessibilityState, disabled: inputProps.editable === false || accessibilityState?.disabled }}
                    autoCapitalize="none"
                    autoCorrect={false}
                    underlineColorAndroid="transparent"
                    {...inputProps}
                    multiline={false}
                    secureTextEntry={isPassword && !showPassword} // Hide text if it's a password and showPassword is false
                    style={[styles.input, { color: colors.text }, expandedPassword && { flex: 0, width: '100%' }, style]} // Apply custom styles if provided
                />

                {isPassword && (
                    <Pressable 
                        onPress={()=>setShowPassword(current=>!current)}
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                        accessibilityHint={showPassword ? 'Conceals the password characters.' : 'Makes the password characters visible on screen.'}
                        accessibilityState={{ disabled: inputProps.editable === false }}
                        disabled={inputProps.editable === false}
                        style={[styles.toggle, expandedPassword && { alignSelf: 'flex-end' }]}
                    >   
                        <Text style={[styles.toggleText, { color: colors.primary }]}>
                            {showPassword ? "Hide" : "Show"}
                        </Text>
                    </Pressable>
                )}
            </View>
            <FieldError nativeID={`${fieldId}-error`} message={error} />
        </View>
    );
});

const styles = StyleSheet.create({
    container: {
        marginBottom: 16,
    },
    label: {
        fontSize: 14,
        fontWeight: '600',
    },
    labelRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, marginBottom: 8 },
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 12,
    },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  toggle: {
    minWidth: 76,
    minHeight: 48,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: {
    fontWeight: '700',
  },
});
