import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import { useAccessibility } from '../context/AccessibilityContext';
import type { EventItem } from '../data/events';
import { useTheme } from '../context/ThemeContext';
import { FriendAvatarStack } from './FriendAvatarStack';
import type { FriendItem } from '../api/friends';
import { formatEventPrice } from '../utils/eventPrice';

// Reused by event lists. The parent supplies the record and decides where a tap navigates.
export function EventCard({ event, onPress, horizontal = false, interestedCount, attendingCount, friendsAttending, isOwnEvent = false }: {
  event: EventItem; onPress: () => void; horizontal?: boolean;
  interestedCount?: number; attendingCount?: number;
  friendsAttending?: FriendItem[];
  isOwnEvent?: boolean;
}) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { textScale } = useAccessibility();
  const effectiveScale = fontScale * textScale;
  const expandedText = effectiveScale > 1.1;
  // Use the persisted image URL, falling back to the event emoji if loading fails.
  const [imageFailed, setImageFailed] = useState(false);
  // Reset a previous failure when this card is given a different image URL.
  useEffect(() => setImageFailed(false), [event.bannerImage]);

  const goingFriends = friendsAttending ?? event.friendsAttending ?? [];
  const interestedTotal = interestedCount ?? event.interestedCount;
  const attendingTotal = attendingCount ?? event.attendingCount;
  const audience = [interestedTotal !== undefined ? `${interestedTotal} interested` : '',
    attendingTotal !== undefined ? `${attendingTotal} attending` : ''].filter(Boolean).join(' · ');
  const statusLabel = event.status === 'cancelled' ? 'Cancelled' : event.status === 'archived' ? 'Archived' : event.status === 'draft' ? 'Draft' : '';
  const shownCategories = horizontal && !expandedText ? event.categories.slice(0, statusLabel ? 1 : 2) : event.categories;
  const hiddenCategoryCount = event.categories.length - shownCategories.length;
  // Keep the existing compact rows at default size. Larger text can grow the
  // row beyond its minimum rather than clipping names, dates or prices.
  const cardHeight = Math.ceil(108 + (Math.max(1, effectiveScale) - 1) * 92);
  const summary = [event.title || 'Untitled draft', isOwnEvent ? 'Mine' : '', statusLabel, event.categories.join(', '),
    event.date, event.time, formatEventPrice(event), event.venue, audience,
    goingFriends.length ? `${goingFriends.length} friends attending` : ''].filter(Boolean).join('. ');

  return (
    <Pressable onPress={onPress} accessible accessibilityRole="button" accessibilityLabel={summary}
      accessibilityHint="Opens the event details."
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, horizontal && [styles.horizontal,
        expandedText ? { minHeight: cardHeight } : { height: cardHeight }]]}>
      <View style={[styles.art, { backgroundColor: event.accent }, horizontal && styles.horizontalArt]}>
        {event.status !== 'draft' && event.bannerImage && !imageFailed ? (
          <Image source={{ uri: event.bannerImage }} style={styles.bannerImage}
            accessible={false} importantForAccessibility="no" onError={() => setImageFailed(true)} />
        ) : (
          <Text style={styles.emoji}>{event.emoji}</Text>
        )}
      </View>
      <View style={[styles.details, horizontal && styles.horizontalDetails]}>
        <View style={[styles.categories, horizontal && !expandedText && styles.horizontalCategories]}>
          {Boolean(statusLabel) && <View style={[styles.categoryBadge, { borderColor: colors.border }]}>
            <Text style={[styles.categoryText, { color: colors.muted }]} numberOfLines={expandedText ? undefined : 1}>{statusLabel}</Text>
          </View>}
          {shownCategories.map(category => <View key={category} style={[styles.categoryBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.categoryText, { color: colors.text }]} numberOfLines={expandedText ? undefined : 1}>{category}</Text>
          </View>)}
          {hiddenCategoryCount > 0 && <Text style={[styles.categoryText, { color: colors.muted }]}>+{hiddenCategoryCount}</Text>}
        </View>
        <View style={[styles.titleRow, expandedText && styles.expandedTitleRow]}>
          <Text style={[styles.title, { color: colors.text }, expandedText && { flex: 0, flexShrink: 1 }]} numberOfLines={expandedText ? undefined : horizontal ? 1 : 2}>{event.title || 'Untitled draft'}</Text>
          <Text style={[styles.price, { color: colors.primary }, expandedText && { maxWidth: '100%', textAlign: 'left' }]} numberOfLines={expandedText ? undefined : 1}>{formatEventPrice(event)}</Text>
        </View>
        <Text style={[styles.meta, { color: colors.primary }]} numberOfLines={expandedText ? undefined : 2}>{event.date} · {event.time}</Text>
        <Text style={[styles.venue, { color: colors.muted }]} numberOfLines={expandedText ? undefined : 1}>⌖ {event.venue}</Text>
        {(audience || goingFriends.length > 0) && <View style={[styles.footer, expandedText && { flexWrap: 'wrap' }]}>
          {Boolean(audience) && <Text style={[styles.audience, { color: colors.muted }]} numberOfLines={expandedText ? undefined : 1}>{audience}</Text>}
          {goingFriends.length > 0 && <FriendAvatarStack friendsAttending={goingFriends} compact />}
        </View>}
      </View>
      {isOwnEvent && <View pointerEvents="none" style={styles.ownershipColumn}>
        <View style={[styles.ownershipBadge, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
          <Text style={[styles.ownershipText, { color: colors.primary }]} numberOfLines={2}>Mine</Text>
        </View>
      </View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', marginBottom: 8 },
  horizontal: { flexDirection: 'row', alignItems: 'center', padding: 6, gap: 8 },
  art: { height: 112, alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' },
  horizontalArt: { width: 80, height: 80, borderRadius: 10, overflow: 'hidden', flexShrink: 0 },
  bannerImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%', resizeMode: 'cover' },
  emoji: { fontSize: 45 },
  categories: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginBottom: 2 },
  horizontalCategories: { flexWrap: 'nowrap', overflow: 'hidden' },
  categoryBadge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 7, borderWidth: 1, flexShrink: 0 },
  categoryText: { fontSize: 9, lineHeight: 11, fontWeight: '700' },
  details: { padding: 8, flex: 1, minWidth: 0 },
  horizontalDetails: { padding: 0, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  expandedTitleRow: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  title: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: '800', lineHeight: 16 },
  price: { maxWidth: '45%', flexShrink: 1, textAlign: 'right', fontSize: 12, lineHeight: 16, fontWeight: '800' },
  meta: { fontSize: 10, lineHeight: 12, marginTop: 2 },
  venue: { fontSize: 10, lineHeight: 12, marginTop: 2 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2, minHeight: 18 },
  audience: { fontSize: 11, lineHeight: 14, fontWeight: '600', flex: 1 },
  // A trailing column centers the badge without covering event text or changing card height.
  ownershipColumn: { width: 40, flexShrink: 0, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'flex-end' },
  ownershipBadge: { maxWidth: '100%', borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 5 },
  ownershipText: { fontSize: 10, lineHeight: 13, fontWeight: '800', textAlign: 'center' },
});
