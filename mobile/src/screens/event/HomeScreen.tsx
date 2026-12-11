
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AccessibleText as Text } from '../../components/AccessibleText';
import { useFocusEffect } from '@react-navigation/native';
import { EventItem, eventCategories } from '../../data/events';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useTheme } from '../../context/ThemeContext';
import { NotificationBell } from '../../components/NotificationBell';
import { EventCard } from '../../components/EventCard';
import { MostPopularEventCard } from '../../components/MostPopularEventCard';
import { CategoryBoxes } from '../../components/CategoryBoxes';
import { AppButton } from '../../components/AppButton';
import { FieldError } from '../../components/FieldError';
import { fetchEventPage } from '../../api/eventDiscovery';
import { usePreferences } from '../../context/PreferencesContext';
import { isAvailableEvent } from '../../utils/eventAvailability';
import { useTabScrollToTop } from '../../utils/useTabScrollToTop';

interface HomeScreenProps {
  events: EventItem[];
  interestedEvents: EventItem[];
  hostedEvents: EventItem[];
  onOpenEvent: (event: EventItem) => void;
  onOpenCategory: (category: string | null) => void;
  onSeeAll: () => void;
  onOpenNotifications: () => void;
}

export function HomeScreen({
  events,
  interestedEvents,
  hostedEvents,
  onOpenEvent,
  onOpenCategory,
  onSeeAll,
  onOpenNotifications
}: HomeScreenProps) {

  const { colors } = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useTabScrollToTop(scroll);
  const { width } = useWindowDimensions();
  const { preferences, loading: preferencesLoading, error: preferencesError, refreshPreferences } = usePreferences();
  const [recommendedEvents, setRecommendedEvents] = useState<EventItem[]>([]);
  const [recommendationsLoading, setRecommendationsLoading] = useState(true);
  const [recommendationsError, setRecommendationsError] = useState<string | null>(null);
  const [recommendationsAttempt, setRecommendationsAttempt] = useState(0);
  const [recommendationsNow, setRecommendationsNow] = useState(Date.now());
  const preferredCategories = eventCategories.filter(category => preferences?.preferences.categories[category]);
  const categoryKey = [...preferredCategories].sort().join(',');
  // Shortcuts only navigate. Saved preferences still personalize Top Picks and
  // put preferred shortcuts first without changing any stored choices.
  const shortcutCategories = [...preferredCategories, ...eventCategories.filter(category => !preferredCategories.includes(category))];

  useFocusEffect(useCallback(() => { void refreshPreferences(); }, [refreshPreferences]));

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    let active = true;
    if (preferencesLoading && !preferences) return () => { active = false; controller.abort(); };
    setRecommendationsLoading(true);
    setRecommendationsError(null);
    setRecommendedEvents([]);
    void fetchEventPage({ categories: categoryKey ? categoryKey.split(',') : [], limit: 12 }, controller.signal)
      .then(page => { if (active) setRecommendedEvents(page.events.slice(0, 4)); })
      .catch(() => {
        if (active && !controller.signal.aborted) setRecommendationsError('Unable to load recommendations. Please try again.');
      })
      .finally(() => { if (active) setRecommendationsLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [categoryKey, Boolean(preferences), recommendationsAttempt]));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const now = Date.now();
      setRecommendationsNow(now);
      const ends = recommendedEvents.map(event => Date.parse(event.endsAt)).filter(end => end > now);
      if (ends.length) timer = setTimeout(update, Math.min(60000, Math.max(1, Math.min(...ends) - now + 1)));
    };
    update();
    return () => { if (timer) clearTimeout(timer); };
  }, [recommendedEvents]);

  const nextEvent = useMemo(() => {
    const now = Date.now();

    return interestedEvents
      .filter(event => {
        const startTime = Date.parse(event.startsAt);
        return Number.isFinite(startTime) && startTime >= now;
      })
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  }, [interestedEvents]);

  const mostPopularEvent = useMemo(() => {
    const eligibleEvents = (hostedEvents ?? []).filter(event =>
      event.status !== 'draft' &&
      event.status !== 'cancelled' &&
      event.status !== 'archived'
    );

    const mostAttended = [...eligibleEvents].sort(
      (a, b) => (b.attendingCount ?? 0) - (a.attendingCount ?? 0)
    )[0];

    if (mostAttended && (mostAttended.attendingCount ?? 0) > 0) {
      return {
        event: mostAttended,
        metricLabel: 'Going',
        metricValue: mostAttended.attendingCount ?? 0
      };
    }

    const mostInterested = [...eligibleEvents].sort(
      (a, b) => (b.interestedCount ?? 0) - (a.interestedCount ?? 0)
    )[0];

    if (mostInterested && (mostInterested.interestedCount ?? 0) > 0) {
      return {
        event: mostInterested,
        metricLabel: 'Interested',
        metricValue: mostInterested.interestedCount ?? 0
      };
    }

    return null;
  }, [hostedEvents]);

  const topPicks = recommendedEvents.filter(event => isAvailableEvent(event, Math.max(recommendationsNow, Date.now())));
  const featuredWidth = Math.min(320, Math.max(220, width - 48));

  return (
    <ScrollView ref={scroll}
      contentContainerStyle={[styles.content, { backgroundColor: colors.background }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.welcomeRow}>
        <Text style={[styles.welcome, { color: colors.muted, fontWeight: 'bold' }]}>Welcome back!</Text>
        <NotificationBell onPress={onOpenNotifications} />
      </View>

      <ScreenHeader
        title="Your Dashboard"
        subtitle="A quick look at your plans and discoveries."
      />

      <Text style={[styles.section, { color: colors.text }]}>
        Your Next Event
      </Text>

      {nextEvent ? (
        <EventCard event={nextEvent} horizontal onPress={() => onOpenEvent(nextEvent)} />
      ) : (
        <View style={[styles.emptyCard, {
          backgroundColor: colors.surface,
          borderColor: colors.border
        }]}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            No upcoming plans yet
          </Text>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Events you're interested in will appear here. Explore events and
            start planning something fun!
          </Text>
          <Text
            onPress={onSeeAll}
            accessibilityRole="link"
            accessibilityLabel="Browse more events in Search"
            style={[styles.detailsLink, { color: colors.primary }]}
          >
            Explore events →
          </Text>
        </View>
      )}

      <View style={styles.sectionTitle}>
        <Text style={[styles.section, { color: colors.text, marginBottom: 0 }]}>
          Top Picks
        </Text>

        <Text
          onPress={onSeeAll}
          accessibilityRole="link"
          accessibilityLabel="See all events in Search"
          style={[styles.seeAll, { color: colors.primary }]}
        >
          See All
        </Text>
      </View>

      <View style={styles.categorySection}>
        <Text style={[styles.categoryLabel, { color: colors.text }]}>Event categories</Text>
        <Text style={[styles.categoryHint, { color: colors.muted }]}>Choose a category to explore matching events in Search.</Text>
        <CategoryBoxes categories={shortcutCategories} onPressCategory={onOpenCategory} />
        {preferencesError && <View>
          <FieldError message={preferencesError} />
          <AppButton title="Reload preferences" variant="quiet" alignment="left" minHeight={40}
            onPress={() => { void refreshPreferences(); }} />
        </View>}
      </View>

      {recommendationsLoading && <ActivityIndicator color={colors.primary} style={styles.recommendationsLoading} />}
      {recommendationsError && <View>
        <FieldError message={recommendationsError} />
        <AppButton title="Retry recommendations" variant="quiet" alignment="left" minHeight={40}
          onPress={() => setRecommendationsAttempt(value => value + 1)} />
      </View>}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.featured}
      >
        {topPicks.map(event => (
          <View key={event.id} style={{ width: featuredWidth }}>
            <EventCard event={event} horizontal onPress={() => onOpenEvent(event)} />
          </View>
        ))}
      </ScrollView>

      {!recommendationsLoading && !recommendationsError && !topPicks.length && (
        <Text style={{ color: colors.muted }}>
          {preferredCategories.length ? 'No recommendations match your preferences right now. Explore a category to find more events.' : 'No events available right now.'}
        </Text>
      )}

      {mostPopularEvent && (
        <MostPopularEventCard
          event={mostPopularEvent.event}
          metricLabel={mostPopularEvent.metricLabel}
          metricValue={mostPopularEvent.metricValue}
          onPress={() => onOpenEvent(mostPopularEvent.event)}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  welcomeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  content: {
    padding: 16,
    paddingBottom: 20,
    flexGrow: 1
  },
  welcome: {
    fontSize: 16,
    marginBottom: 0
  },
  section: {
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 6
  },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 6
  },
  emptyText: {
    fontSize: 12,
    lineHeight: 18
  },
  sectionTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6
  },
  seeAll: {
    fontSize: 11,
    fontWeight: '700'
  },
  featured: {
    gap: 8,
    paddingBottom: 8
  },
  categorySection: { gap: 8, marginBottom: 10 },
  categoryLabel: { fontSize: 13, fontWeight: '700' },
  categoryHint: { fontSize: 12, lineHeight: 17 },
  recommendationsLoading: { marginBottom: 10 },
  detailsLink: {
    fontSize: 11,
    fontWeight: '800',
    marginTop: 6
  }
});
