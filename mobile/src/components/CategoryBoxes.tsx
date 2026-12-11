import { ImageBackground, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import type { ImageSourcePropType } from 'react-native';
import { useTheme } from '../context/ThemeContext';

interface Props {
  categories: string[];
  onPressCategory: (category: string | null) => void;
}

// Local covers stay available when events expire or remote images cannot load.
const covers: Record<string, ImageSourcePropType> = {
  All: require('../../assets/categories/music.jpg'),
  Music: require('../../assets/categories/music.jpg'),
  Dance: require('../../assets/categories/dance.jpg'),
  Food: require('../../assets/categories/food.jpg'),
  Film: require('../../assets/categories/film.jpg'),
  Workshop: require('../../assets/categories/workshop.jpg'),
  Art: require('../../assets/categories/art.jpg'),
};

// Keep the name on an opaque backing so every photo and pressed state has the
// same text contrast. The rest of each category still shows its cover image.
export function CategoryBoxes({ categories, onPressCategory }: Props) {
  const { colors } = useTheme();
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.boxes}>
    {['All', ...categories].map(category => <Pressable key={category}
      accessibilityRole="button" accessibilityLabel={category === 'All' ? 'Browse all events in Search' : `Browse ${category} events in Search`}
      onPress={() => onPressCategory(category === 'All' ? null : category)}
      style={({ pressed }) => [styles.box, { backgroundColor: colors.primary, borderColor: pressed ? colors.primary : colors.border }]}>
      <ImageBackground source={covers[category] || covers.All} resizeMode="cover" style={styles.cover} accessible={false}>
        <View pointerEvents="none" style={styles.shade} />
        <View pointerEvents="none" style={styles.caption}>
          <Text style={styles.label}>{category}</Text>
        </View>
      </ImageBackground>
    </Pressable>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  boxes: { gap: 10, paddingBottom: 4 },
  box: { width: 132, minHeight: 96, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  cover: { flex: 1, minHeight: 96 },
  shade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0, 0, 0, 0.56)' },
  caption: { flex: 1, minHeight: 96, justifyContent: 'flex-end', padding: 12 },
  label: { alignSelf: 'flex-start', color: '#FFFFFF', backgroundColor: '#211D2B',
    borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, fontSize: 16, fontWeight: '900' },
});
