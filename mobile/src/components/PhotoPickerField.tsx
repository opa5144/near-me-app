
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import * as ImagePicker from 'expo-image-picker';
import { MAX_PHOTOS, preparePhoto } from '../api/photos';
import type { EditablePhoto } from '../api/photos';
import { AppButton } from './AppButton';
import { useTheme } from '../context/ThemeContext';
import { FieldError } from './FieldError';

export interface PhotoPickerFieldProps {
  photos: EditablePhoto[];
  onChange: (photos: EditablePhoto[]) => void;
  disabled?: boolean;
  label?: string;
  onBusyChange?: (busy: boolean) => void;
  error?: string | null;
  onBlur?: (photos: EditablePhoto[]) => void;
  maxPhotos?: number;
  getImageHeaders?: (uri: string) => Record<string, string> | undefined;
}

export function PhotoPickerField({ photos, onChange, disabled = false, label = 'Photos', onBusyChange, error, onBlur, maxPhotos = MAX_PHOTOS, getImageHeaders }: PhotoPickerFieldProps) {
  const { colors } = useTheme();
  // Existing event/store forms keep five photos; single-image callers can opt into one.
  const photoLimit = Number.isInteger(maxPhotos) ? Math.max(1, Math.min(MAX_PHOTOS, maxPhotos)) : MAX_PHOTOS;
  const [busy, setBusy] = useState(false);
  const [operationError, setOperationError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const latest = useRef({ photos, onChange, disabled, onBusyChange, onBlur, photoLimit });
  latest.current = { photos, onChange, disabled, onBusyChange, onBlur, photoLimit };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function addPhoto() {
    if (busyRef.current || latest.current.disabled || latest.current.photos.length >= latest.current.photoLimit) return;
    busyRef.current = true;
    setOperationError(null);
    setBusy(true);
    latest.current.onBusyChange?.(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        if (mounted.current) setOperationError('Allow access to your photo library to add a photo.');
        return;
      }
      // Add one cropped photo at a time; Expo cannot crop a multiple selection.
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 1 });
      if (result.canceled || !result.assets?.length || !mounted.current) return;
      const prepared = await preparePhoto(result.assets[0].uri);
      if (mounted.current && latest.current.photos.length < latest.current.photoLimit) {
        const next = [...latest.current.photos, prepared];
        latest.current.onChange(next);
        latest.current.onBlur?.(next);
      }
    } catch (error: unknown) {
      if (mounted.current) setOperationError(error instanceof Error ? error.message : 'This photo could not be prepared.');
    } finally {
      busyRef.current = false;
      if (mounted.current) {
        setBusy(false);
        latest.current.onBusyChange?.(false);
      }
    }
  }

  function changeOrder(index: number, target: number) {
    if (busyRef.current || disabled || target < 0 || target >= photos.length) return;
    const reordered = [...photos];
    const [photo] = reordered.splice(index, 1);
    reordered.splice(target, 0, photo);
    onChange(reordered);
    setOperationError(null);
    onBlur?.(reordered);
  }

  const blocked = busy || disabled;
  return <View style={styles.container}>
    <Text style={[styles.label, { color: colors.text }]}>{label} ({photos.length}/{photoLimit})</Text>
    <Text style={[styles.help, { color: colors.muted }]}>{photoLimit === 1 ? 'Choose one photo to preview. Remove it to choose another.' : `Optional. The first photo is the cover. Add up to ${photoLimit} photos.`}</Text>
    {photos.map((photo, index) => <View key={photo.id || photo.uri} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Image
        source={{ uri: photo.uri, headers: getImageHeaders?.(photo.uri) }}
        style={styles.preview}
        accessibilityLabel={index === 0 ? 'Cover photo' : 'Photo ' + (index + 1)}
        accessible={true}
      />
      <View style={styles.controls}>
        <Text style={[styles.photoLabel, { color: colors.text }]}>{index === 0 ? 'Cover photo' : 'Photo ' + (index + 1)}</Text>
        <View style={styles.actions}>
          {index > 0 && <Pressable disabled={blocked} onPress={() => changeOrder(index, 0)} accessibilityRole="button" accessibilityLabel={'Make photo ' + (index + 1) + ' the cover'} style={styles.action}>
            <Text style={{ color: blocked ? colors.muted : colors.primary }}>Make cover</Text>
          </Pressable>}
          <Pressable disabled={blocked || index === 0} onPress={() => changeOrder(index, index - 1)} accessibilityRole="button" accessibilityLabel={'Move photo ' + (index + 1) + ' earlier'} style={styles.action}>
            <Text style={{ color: blocked || index === 0 ? colors.muted : colors.primary }}>Earlier</Text>
          </Pressable>
          <Pressable disabled={blocked || index === photos.length - 1} onPress={() => changeOrder(index, index + 1)} accessibilityRole="button" accessibilityLabel={'Move photo ' + (index + 1) + ' later'} style={styles.action}>
            <Text style={{ color: blocked || index === photos.length - 1 ? colors.muted : colors.primary }}>Later</Text>
          </Pressable>
          <Pressable disabled={blocked} onPress={() => { if (!busyRef.current && !disabled) { const next = photos.filter((_, itemIndex) => itemIndex !== index); onChange(next); setOperationError(null); onBlur?.(next); } }} accessibilityRole="button" accessibilityLabel={'Remove photo ' + (index + 1)} style={styles.action}>
            <Text style={{ color: blocked ? colors.muted : colors.primary }}>Remove</Text>
          </Pressable>
        </View>
      </View>
    </View>)}
    {busy && <ActivityIndicator color={colors.primary} style={styles.busy} accessibilityLabel="Preparing photo" />}
    <AppButton title={busy ? 'Preparing photo...' : 'Add photo'} variant="secondary" onPress={addPhoto} disabled={blocked || photos.length >= photoLimit} />
    <FieldError message={operationError || error} />
  </View>;
}

const styles = StyleSheet.create({
  container: { marginBottom: 18 },
  label: { fontSize: 14, fontWeight: '700', marginBottom: 6 },
  help: { fontSize: 12, lineHeight: 18, marginBottom: 12 },
  card: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', marginBottom: 10 },
  preview: { width: '100%', height: 150, resizeMode: 'cover' },
  controls: { padding: 10 },
  photoLabel: { fontWeight: '700', fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  action: { paddingVertical: 10, paddingHorizontal: 8 },
  busy: { marginVertical: 10 },
});
