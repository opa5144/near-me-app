import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AccessibleModal as Modal } from './AccessibleModal';
import { AccessibleText as Text } from './AccessibleText';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PersistedPhoto } from '../api/photos';
import { AppButton } from './AppButton';
import { useTheme } from '../context/ThemeContext';
import { useAccessibility } from '../context/AccessibilityContext';

const HERO_HEIGHT = 180;

export interface PhotoCollectionProps {
  photos: PersistedPhoto[];
  fallbackUri?: string;
  title?: string;
  emoji?: string;
  accent?: string;
  mode?: 'hero' | 'gallery' | 'both';
  getImageHeaders?: (uri: string) => Record<string, string> | undefined;
}

function PhotoImage({ uri, label, full = false, accessible = true, headers }: { uri: string; label: string; full?: boolean; accessible?: boolean; headers?: Record<string, string> }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri, headers?.Authorization]);
  return failed ? <View style={styles.unavailable} accessible={accessible} accessibilityRole={accessible ? 'image' : undefined}
    accessibilityLabel={accessible ? `${label}. Photo unavailable.` : undefined}
    accessibilityElementsHidden={!accessible} importantForAccessibility={accessible ? 'yes' : 'no-hide-descendants'}>
    <Text accessible={false} style={{ color: colors.muted }}>Photo unavailable</Text>
  </View>
    : <Image source={{ uri, headers }} accessibilityLabel={accessible ? label : undefined} accessible={accessible}
      accessibilityElementsHidden={!accessible} importantForAccessibility={accessible ? 'yes' : 'no'}
      onError={() => setFailed(true)} style={styles.image} resizeMode={full ? 'contain' : 'cover'} />;
}

// One display serves event/store details and read-only history without navigation params.
export function PhotoCollection({ photos, fallbackUri, title = 'Photos', emoji, accent, mode = 'both', getImageHeaders }: PhotoCollectionProps) {
  const { colors } = useTheme();
  const { reduceMotion } = useAccessibility();
  const items = useMemo(() => photos.length ? photos : fallbackUri ? [{ id: 'legacy', url: fallbackUri }] : [], [photos, fallbackUri]);
  const signature = items.map(photo => photo.id + ':' + photo.url).join('|');
  const [heroWidth, setHeroWidth] = useState(0);
  const [heroIndex, setHeroIndex] = useState(0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerHeight, setViewerHeight] = useState(0);
  const [viewerWidth, setViewerWidth] = useState(0);
  const heroList = useRef<FlatList<PersistedPhoto>>(null);
  const viewerList = useRef<FlatList<PersistedPhoto>>(null);
  useEffect(() => {
    setHeroIndex(0);
    setViewerIndex(null);
    heroList.current?.scrollToOffset({ offset: 0, animated: false });
  }, [signature]);
  useEffect(() => {
    // Paging offsets belong to the measured viewport, not the previous rotation.
    setHeroIndex(0);
    heroList.current?.scrollToOffset({ offset: 0, animated: false });
  }, [heroWidth]);

  const clampIndex = (index: number) => Math.max(0, Math.min(items.length - 1, index));
  const moveViewer = (index: number) => {
    const next = clampIndex(index);
    setViewerIndex(next);
    viewerList.current?.scrollToIndex({ index: next, animated: !reduceMotion });
  };

  if (mode === 'gallery' && !items.length) return null;
  return <View style={styles.collection}>
    {/* The modal is a sibling so hiding this background never hides its viewer. */}
    <View accessibilityElementsHidden={viewerIndex !== null} importantForAccessibility={viewerIndex !== null ? 'no-hide-descendants' : 'auto'}>
    {mode !== 'gallery' && <>
      <View onLayout={event => setHeroWidth(event.nativeEvent.layout.width)} style={[styles.hero, { backgroundColor: accent || colors.surface }]}>
        {items.length && heroWidth > 0 ? <FlatList ref={heroList} data={items} extraData={heroIndex} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: heroWidth, height: HERO_HEIGHT }}
          keyExtractor={photo => photo.id} getItemLayout={(_, index) => ({ index, length: heroWidth, offset: heroWidth * index })}
          onMomentumScrollEnd={event => setHeroIndex(clampIndex(Math.round(event.nativeEvent.contentOffset.x / heroWidth)))}
          renderItem={({ item, index }) => <Pressable accessibilityRole="button" accessibilityLabel={'Cover slideshow for ' + title + ', photo ' + (index + 1) + ' of ' + items.length}
            accessibilityHint="Opens the full-screen photo viewer."
            accessible={index === heroIndex} accessibilityElementsHidden={index !== heroIndex}
            importantForAccessibility={index === heroIndex ? 'yes' : 'no-hide-descendants'}
            onPress={() => setViewerIndex(index)} style={{ width: heroWidth, height: HERO_HEIGHT }}>
            <PhotoImage accessible={false} uri={item.url} headers={getImageHeaders?.(item.url)} label={title + ', photo ' + (index + 1)} />
          </Pressable>} /> : !items.length ? <Text style={[styles.emoji, { color: colors.text }]}>{emoji || 'No photos'}</Text> : null}
        {items.length > 0 && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.count}><Text style={styles.countText}>{heroIndex + 1} / {items.length}</Text></View>}
      </View>
      {items.length > 1 && <View style={styles.dots}>{items.map((photo, index) => <View key={photo.id} style={[styles.dot, { backgroundColor: index === heroIndex ? colors.primary : colors.border }]} />)}</View>}
    </>}
    {mode !== 'hero' && items.length > 0 && <>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Photo gallery</Text>
      {/* One square-thumbnail rail keeps a fifth photo from adding another row. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbnails}>{items.map((photo, index) => <Pressable key={photo.id} onPress={() => setViewerIndex(index)}
        accessibilityRole="button" accessibilityLabel={'Photo gallery for ' + title + ', photo ' + (index + 1) + ' of ' + items.length}
        accessibilityHint="Opens this photo in the full-screen viewer." style={styles.thumbnail}>
        <PhotoImage accessible={false} uri={photo.url} headers={getImageHeaders?.(photo.url)} label={title + ', photo ' + (index + 1)} />
      </Pressable>)}</ScrollView>
    </>}
    </View>
    <Modal visible={viewerIndex !== null && items.length > 0} animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setViewerIndex(null)}>
      <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={[styles.viewer, { backgroundColor: colors.background }]}>
        <View style={styles.viewerHeader}>
          <Text numberOfLines={1} style={[styles.viewerTitle, { color: colors.text }]}>{title}</Text>
          <AppButton title="Close" accessibilityLabel="Close photo viewer" variant="quiet" minHeight={44} onPress={() => setViewerIndex(null)} />
        </View>
        <View style={styles.viewerPages} onLayout={event => {
          setViewerHeight(event.nativeEvent.layout.height);
          setViewerWidth(event.nativeEvent.layout.width);
        }}>
        {viewerIndex !== null && items.length > 0 && viewerHeight > 0 && viewerWidth > 0 && <FlatList key={'viewer-' + viewerWidth + '-' + viewerHeight} ref={viewerList} data={items} extraData={viewerIndex}
          horizontal pagingEnabled showsHorizontalScrollIndicator={false} initialScrollIndex={clampIndex(viewerIndex)}
          keyExtractor={photo => photo.id} style={{ width: viewerWidth, height: viewerHeight }}
          getItemLayout={(_, index) => ({ index, length: viewerWidth, offset: viewerWidth * index })}
          onMomentumScrollEnd={event => setViewerIndex(clampIndex(Math.round(event.nativeEvent.contentOffset.x / viewerWidth)))}
          renderItem={({ item, index }) => <View accessibilityElementsHidden={index !== viewerIndex}
            importantForAccessibility={index === viewerIndex ? 'auto' : 'no-hide-descendants'} style={{ width: viewerWidth, height: viewerHeight }}>
            <PhotoImage full uri={item.url} headers={getImageHeaders?.(item.url)} label={'Full-screen photo for ' + title + ', photo ' + (index + 1) + ' of ' + items.length} />
          </View>} />}
        </View>
        <View style={styles.viewerFooter}>
          <AppButton title="Previous photo" variant="quiet" style={styles.viewerNavigation} disabled={viewerIndex === null || viewerIndex === 0} onPress={() => moveViewer((viewerIndex ?? 0) - 1)} />
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{(viewerIndex ?? 0) + 1} / {items.length}</Text>
          <AppButton title="Next photo" variant="quiet" style={styles.viewerNavigation} disabled={viewerIndex === null || viewerIndex >= items.length - 1} onPress={() => moveViewer((viewerIndex ?? 0) + 1)} />
        </View>
      </SafeAreaView>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  collection: { marginBottom: 10 },
  hero: { height: HERO_HEIGHT, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  unavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8 },
  emoji: { fontSize: 48 },
  count: { position: 'absolute', bottom: 8, right: 8, backgroundColor: '#00000099', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  countText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 5, justifyContent: 'center', paddingTop: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  heading: { fontSize: 14, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  thumbnails: { flexDirection: 'row', gap: 6 },
  thumbnail: { width: 64, height: 64, borderRadius: 8, overflow: 'hidden' },
  viewer: { flex: 1 },
  viewerHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 },
  viewerTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  viewerPages: { flex: 1 },
  viewerNavigation: { maxWidth: '100%', flexShrink: 1 },
  viewerFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8 },
});
