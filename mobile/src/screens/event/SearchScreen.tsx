import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ElementRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AccessibleText as Text } from '../../components/AccessibleText';
import { AccessibleTextInput as TextInput } from '../../components/AccessibleTextInput';
import { useFocusEffect } from '@react-navigation/native';

import { EventItem, categories, eventCategories } from '../../data/events';
import type { StoreItem } from '../../api/stores';
import { fetchStores } from '../../api/stores';
import { fetchEventPage } from '../../api/eventDiscovery';
import type { EventPage, EventPagination } from '../../api/eventDiscovery';

import { EventCard } from '../../components/EventCard';
import { StoreCard } from '../../components/StoreCard';
import { ScreenHeader } from '../../components/ScreenHeader';
import { CategoryFilter } from '../../components/CategoryFilter';
import { ContentTypeFilter } from '../../components/ContentTypeFilter';
import type { ContentType } from '../../components/ContentTypeFilter';
import { SearchBar } from '../../components/SearchBar';
import { AppButton } from '../../components/AppButton';
import { FieldError } from '../../components/FieldError';

import { useTheme } from '../../context/ThemeContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import { useUserData } from '../../context/UserDataContext';
import { useTabScrollToTop } from '../../utils/useTabScrollToTop';
import { isAvailableEvent } from '../../utils/eventAvailability';

const emptyPagination = (): EventPagination => ({
  limit: 12, hasNext: false, hasPrevious: false, nextCursor: null, previousCursor: null,
});

// API events may carry a host ID or a populated host. Names are never ownership keys.
function isOwnedEvent(event: EventItem, userId: string | null): boolean {
  const hostId = typeof event.hostId === 'string' ? event.hostId : event.hostId?._id;
  return Boolean(userId && typeof hostId === 'string' && hostId.toLowerCase() === userId);
}

export function SearchScreen({
  categoryRequest,
  onOpenEvent,
  onOpenStore
}: {
  events?: EventItem[];
  categoryRequest?: { category: string | null; requestId: number };
  onOpenEvent: (event: EventItem) => void;
  onOpenStore: (store: StoreItem) => void;
}) {
  const { colors } = useTheme();
  const { reduceMotion } = useAccessibility();
  const { user, profileLoading, profileError, refreshProfile } = useUserData();
  const currentUserId = typeof user?._id === 'string' && /^[a-f0-9]{24}$/i.test(user._id)
    ? user._id.toLowerCase() : null;
  const scroll = useRef<ElementRef<typeof ScrollView> | null>(null);
  useTabScrollToTop(scroll);
  const resultsOffset = useRef(0);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedType, setSelectedType] = useState<ContentType>('All');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [hideMyEvents, setHideMyEvents] = useState(false);
  const [priceText, setPriceText] = useState('');
  const [maxPrice, setMaxPrice] = useState<number | undefined>(undefined);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [page, setPage] = useState({ filterKey: '', cursor: null as string | null, number: 1 });
  const [pageResult, setPageResult] = useState<EventPage & { requestKey: string }>({
    requestKey: '', events: [], pagination: emptyPagination(),
  });
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsFailure, setEventsFailure] = useState<{ requestKey: string; message: string } | null>(null);
  const [eventsAttempt, setEventsAttempt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [stores, setStores] = useState<StoreItem[]>([]);
  const [storesLoading, setStoresLoading] = useState(true);
  const [storesError, setStoresError] = useState<string | null>(null);
  const [storesAttempt, setStoresAttempt] = useState(0);
  const [appliedCategoryRequest, setAppliedCategoryRequest] = useState<number | null>(null);
  const queryDebounceRevision = useRef(0);
  const pendingCategoryRequest = Boolean(categoryRequest && categoryRequest.requestId !== appliedCategoryRequest);

  useEffect(() => {
    const revision = ++queryDebounceRevision.current;
    const timer = setTimeout(() => {
      if (revision === queryDebounceRevision.current) setDebouncedQuery(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Home sends an explicit navigation request, not a persistent Search filter.
  // Consume it once on focus so later manual edits and ordinary tab visits stay
  // intact. A new ID also makes repeated presses of the same category reset it.
  useFocusEffect(useCallback(() => {
    if (!pendingCategoryRequest || !categoryRequest) return;
    ++queryDebounceRevision.current;
    const category = categoryRequest.category && eventCategories.includes(categoryRequest.category)
      ? categoryRequest.category : null;
    setQuery(''); setDebouncedQuery('');
    setSelectedType('Events'); setSelectedCategories(category ? [category] : []);
    setHideMyEvents(false); setPriceText(''); setMaxPrice(undefined); setPriceError(null);
    setPage({ filterKey: '', cursor: null, number: 1 });
    setPageResult({ requestKey: '', events: [], pagination: emptyPagination() });
    setEventsFailure(null); setEventsLoading(true);
    setAppliedCategoryRequest(categoryRequest.requestId);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [pendingCategoryRequest, categoryRequest?.category, categoryRequest?.requestId]));

  const categoryKey = [...selectedCategories].sort().join(',');
  const eventCategoryKey = selectedCategories.filter(category => eventCategories.includes(category)).sort().join(',');
  const eventSearchEnabled = selectedType !== 'Stores' &&
    (!hideMyEvents || Boolean(currentUserId)) &&
    (selectedCategories.length === 0 || Boolean(eventCategoryKey));
  const filterKey = JSON.stringify([debouncedQuery, selectedType, categoryKey, hideMyEvents, maxPrice, currentUserId]);
  const cursor = page.filterKey === filterKey ? page.cursor : null;
  const pageNumber = page.filterKey === filterKey ? page.number : 1;
  const requestKey = JSON.stringify([filterKey, cursor]);

  // Filter changes immediately use a first-page cursor. Remember the new key so
  // restoring an earlier filter cannot accidentally restore its older page.
  useEffect(() => {
    setPage({ filterKey, cursor: null, number: 1 });
  }, [filterKey]);

  useFocusEffect(useCallback(() => { void refreshProfile(); }, [refreshProfile]));

  useFocusEffect(useCallback(() => {
    let active = true;
    const controller = new AbortController();
    // Do not request or briefly display the previous query/page while a Home
    // category navigation is being applied by the focus handler above.
    if (pendingCategoryRequest) return () => { active = false; controller.abort(); };
    if (!eventSearchEnabled) {
      setEventsLoading(false);
      setPageResult({ requestKey, events: [], pagination: emptyPagination() });
      setEventsFailure(null);
      return () => { active = false; controller.abort(); };
    }
    setEventsLoading(true);
    setEventsFailure(null);
    // Replacing this record keeps only the current page's event data in memory.
    setPageResult({ requestKey, events: [], pagination: emptyPagination() });
    void fetchEventPage({
      q: debouncedQuery, categories: eventCategoryKey ? eventCategoryKey.split(',') : [],
      hideMine: hideMyEvents, maxPrice, cursor, limit: 12,
    }, controller.signal)
      .then(result => { if (active) setPageResult({ ...result, requestKey }); })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setEventsFailure({ requestKey, message: 'Unable to load this event page. Check your connection and try again.' });
        }
      })
      .finally(() => { if (active) setEventsLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [requestKey, eventSearchEnabled, eventsAttempt, pendingCategoryRequest]));

  useFocusEffect(useCallback(() => {
    let active = true;
    const controller = new AbortController();
    if (pendingCategoryRequest) return () => { active = false; controller.abort(); };
    if (selectedType === 'Events') {
      setStoresLoading(false);
      return () => { active = false; controller.abort(); };
    }
    setStoresLoading(true);
    setStoresError(null);
    void fetchStores(controller.signal)
      .then(saved => { if (active) setStores(saved); })
      .catch(() => {
        if (active && !controller.signal.aborted) setStoresError('Unable to load stores. Check your connection and try again.');
      })
      .finally(() => { if (active) setStoresLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [storesAttempt, selectedType, pendingCategoryRequest]));

  // Hide an event at its exact end even if the user leaves this page open.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const instant = Date.now();
      setNow(instant);
      const ends = pageResult.events.map(event => Date.parse(event.endsAt)).filter(end => end > instant);
      if (ends.length) timer = setTimeout(update, Math.min(60000, Math.max(1, Math.min(...ends) - instant + 1)));
    };
    update();
    return () => { if (timer) clearTimeout(timer); };
  }, [pageResult.events]);

  const filteredEvents = pageResult.requestKey === requestKey && eventSearchEnabled
    ? pageResult.events.filter(event => isAvailableEvent(event, Math.max(now, Date.now()))) : [];
  const pagination = pageResult.requestKey === requestKey ? pageResult.pagination : emptyPagination();
  const eventsError = eventsFailure?.requestKey === requestKey ? eventsFailure.message : null;
  const filteredStores = useMemo(() => {
    if (selectedType === 'Events') return [];
    return stores.filter(store =>
      (selectedCategories.length === 0 || store.categories.some(category => selectedCategories.includes(category))) &&
      (store.name + ' ' + store.description + ' ' + store.address + ' ' + store.categories.join(' '))
        .toLowerCase().includes(query.trim().toLowerCase())
    );
  }, [stores, selectedCategories, selectedType, query]);

  const handleSelectType = (type: ContentType) => {
    setSelectedType(type);
    setSelectedCategories([]);
  };

  // Price changes are validated and applied only after leaving the input.
  const commitPrice = () => {
    const value = priceText.trim();
    if (!value) { setPriceError(null); setMaxPrice(undefined); return; }
    const amount = Number(value);
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value) || !Number.isFinite(amount) ||
        amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
      setPriceError('Enter a non-negative price with up to two decimal places.');
      return;
    }
    setPriceError(null);
    setMaxPrice(amount);
  };

  const changePage = (nextCursor: string | null, number: number) => {
    if (!nextCursor || eventsLoading || priceError) return;
    setPage({ filterKey, cursor: nextCursor, number });
    scroll.current?.scrollTo({ y: Math.max(0, resultsOffset.current - 8), animated: !reduceMotion });
  };

  const showEvents = selectedType !== 'Stores';
  const showStores = selectedType !== 'Events';
  const noResults = (!showEvents || !eventsLoading && !eventsError) && (!showStores || !storesLoading && !storesError) &&
    !filteredEvents.length && !filteredStores.length;

  if (pendingCategoryRequest) return <View style={[styles.categoryOpening, { backgroundColor: colors.background }]}>
    <ActivityIndicator accessibilityLabel="Opening category search" color={colors.primary} />
  </View>;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader eyebrow="Discover something new" title="What do you want to do?" subtitle="Search by activity, place, or mood." />
        <SearchBar value={query} onChangeText={setQuery} placeholder="Try 'live music' or 'pottery'" />
        <ContentTypeFilter selectedType={selectedType} onSelectType={handleSelectType} />
        <CategoryFilter categories={categories} selectedCategory={selectedCategories} onChangeCategories={setSelectedCategories} />

        {showEvents && <View>
          <Text style={[styles.fieldLabel, { color: colors.text }]}>Maximum ticket price ($)</Text>
          <TextInput value={priceText} onChangeText={setPriceText} onBlur={commitPrice}
            keyboardType="decimal-pad" returnKeyType="done" maxLength={18} placeholder="No limit" placeholderTextColor={colors.muted}
            accessibilityLabel="Maximum ticket price in dollars" autoCorrect={false}
            style={[styles.priceInput, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]} />
          <FieldError message={priceError} />
          <Text style={[styles.accountStatus, { color: colors.muted }]}>Leave blank for any price. Enter 0 for free events.</Text>
          <View style={styles.ownershipFilter}>
            <Text style={[styles.ownershipLabel, { color: colors.text }]}>Hide my events</Text>
            <Switch value={hideMyEvents} onValueChange={setHideMyEvents} disabled={!currentUserId}
              accessibilityLabel="Hide my events" trackColor={{ false: colors.border, true: colors.primary }} thumbColor={colors.surface} />
          </View>
          {!currentUserId && (profileLoading
            ? <Text style={[styles.accountStatus, { color: colors.muted }]}>Loading your account...</Text>
            : <View>
              <FieldError message={profileError || 'Your account could not be loaded. Reload it to use this filter.'} />
              <AppButton title="Reload account" variant="quiet" alignment="left" minHeight={40}
                onPress={() => { void refreshProfile(true); }} />
            </View>)}
        </View>}

        <View style={styles.resultsHeader} onLayout={event => { resultsOffset.current = event.nativeEvent.layout.y; }}>
          <Text style={[styles.results, { color: colors.text }]}>{selectedType === 'All' ? 'Stores and events' : selectedType}</Text>
          <Text style={[styles.count, { color: colors.muted }]}>
            {showEvents ? String(filteredEvents.length) + ' events on this page' : String(filteredStores.length) + ' results'}
          </Text>
        </View>

        {showEvents && <View>
          {eventsLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : eventsError ? <View>
            <FieldError message={eventsError} />
            <AppButton title="Retry events" variant="secondary" onPress={() => setEventsAttempt(value => value + 1)} />
            {cursor && <AppButton title="Back to first page" variant="quiet" onPress={() => setPage({ filterKey, cursor: null, number: 1 })} />}
          </View> : filteredEvents.map(event => <EventCard key={event.id} event={event} horizontal
            isOwnEvent={isOwnedEvent(event, currentUserId)} onPress={() => onOpenEvent(event)} />)}
          {(filteredEvents.length > 0 || pagination.hasPrevious || pagination.hasNext) && !eventsError && <View style={styles.pagination}>
            <AppButton title="Previous page" accessibilityLabel={`Previous page, event results page ${Math.max(1, pageNumber - 1)}`}
              style={styles.pageButton} textStyle={styles.pageButtonText} variant="secondary" minHeight={44}
              disabled={eventsLoading || !pagination.hasPrevious || Boolean(priceError)}
              onPress={() => changePage(pagination.previousCursor, Math.max(1, pageNumber - 1))} />
            <Text accessibilityLiveRegion="polite" style={[styles.pageNumber, { color: colors.text }]}>Page {pageNumber}</Text>
            <AppButton title="Next page" accessibilityLabel={`Next page, event results page ${pageNumber + 1}`}
              style={styles.pageButton} textStyle={styles.pageButtonText} variant="secondary" minHeight={44}
              disabled={eventsLoading || !pagination.hasNext || Boolean(priceError)}
              onPress={() => changePage(pagination.nextCursor, pageNumber + 1)} />
          </View>}
        </View>}

        {showStores && <View>
          {selectedType === 'All' && <Text style={[styles.results, styles.storeHeading, { color: colors.text }]}>Stores: {filteredStores.length}</Text>}
          {storesLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : storesError ? <View>
            <FieldError message={storesError} />
            <AppButton title="Retry stores" variant="secondary" onPress={() => setStoresAttempt(value => value + 1)} />
          </View> : filteredStores.map(store => <StoreCard key={store.id} store={store} horizontal onPress={() => onOpenStore(store)} />)}
        </View>}

        {noResults && <Text style={[styles.empty, { color: colors.muted }]}>No results match that search. Try another term or category.</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  categoryOpening: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20, gap: 16, paddingBottom: 32 },
  resultsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  ownershipFilter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 12 },
  ownershipLabel: { flex: 1, fontSize: 13, fontWeight: '700' },
  accountStatus: { fontSize: 12, lineHeight: 17 },
  fieldLabel: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  priceInput: { minHeight: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontSize: 14 },
  results: { fontSize: 15, fontWeight: '900' },
  count: { fontSize: 11, flexShrink: 1, textAlign: 'right' },
  empty: { fontSize: 13, paddingVertical: 24, lineHeight: 20 },
  pagination: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 6 },
  pageButton: { flexGrow: 1, flexBasis: 100, paddingHorizontal: 10 },
  pageButtonText: { textAlign: 'center' },
  pageNumber: { fontSize: 12, fontWeight: '700' },
  loading: { paddingVertical: 24 },
  storeHeading: { marginBottom: 8 },
});
