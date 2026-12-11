import { Modal as NativeModal, StyleSheet, View } from 'react-native';
import type { ModalProps } from 'react-native';
import { useAccessibility } from '../context/AccessibilityContext';

type Props = Omit<ModalProps, 'onRequestClose'> & { onRequestClose?: () => void };

// Keep the native modal's focus isolation and Android Back handling while every
// overlay follows the same device/app motion preference.
export function AccessibleModal({ animationType, children, onAccessibilityEscape, onRequestClose,
  supportedOrientations = ['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right'], ...props }: Props) {
  const { reduceMotion } = useAccessibility();
  return <NativeModal {...props} supportedOrientations={supportedOrientations}
    onRequestClose={onRequestClose} animationType={reduceMotion ? 'none' : animationType}>
    <View style={styles.content} accessibilityViewIsModal collapsable={false}
      onAccessibilityEscape={onAccessibilityEscape ?? onRequestClose}>
      {children}
    </View>
  </NativeModal>;
}

const styles = StyleSheet.create({ content: { flex: 1 } });
