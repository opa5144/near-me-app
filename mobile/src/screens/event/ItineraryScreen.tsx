import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Share,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { EventItem } from '../../data/events';
import { EventCard } from '../../components/EventCard';
import { ScreenHeader } from '../../components/ScreenHeader';
import { AppText } from '../../components/AppText';
import { FieldError } from '../../components/FieldError';
import { ItineraryActionBar } from '../../components/ItineraryActionBar';
import { SaveItineraryModal } from '../../components/SaveItineraryModal';
import { SavedItinerariesSection } from '../../components/SavedItinerariesSection';
import { EventDayPicker } from '../../components/EventDayPicker';
import { addEventsToCalendarAndOpen } from '../../utils/eventCalendar';
import { fetchSurpriseEvents } from '../../api/eventDiscovery';
import { useTheme } from '../../context/ThemeContext';
import { usePreferences } from '../../context/PreferencesContext';
import { eventPriceAmount } from '../../utils/eventPrice';
import { evaluateSmartPlan, generateSurprisePlan, buildFullPlanMapsUrl } from '../../utils/routeFeasibility';
import type { FeasibilityPolicy } from '../../utils/routeFeasibility';
import { useEvents, SavedItinerary } from '../../context/EventsContext'; // Context types and persistence actions.
import { isAvailableEvent } from '../../utils/eventAvailability';
import { eventDayKey, localTodayKey } from '../../utils/eventDay';
import { formatCalendarDate, parseDisplayDate } from '../../utils/dateFormat';

const MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
const FEASIBILITY_POLICY: FeasibilityPolicy = {
  travelMode: 'DRIVE',
  bufferSeconds: 600,
  maxLegDurationSeconds: 3600,
  maxApiCallsPerRun: 2,
};

type BudgetOption = {
  id: string;
  label: string;
  maxAmount: number | null; // null = no limit
};

const BUDGET_OPTIONS: BudgetOption[] = [
  { id: 'any', label: 'Any', maxAmount: null },
  { id: 'free', label: 'Free', maxAmount: 0 },
  { id: '25', label: '$25', maxAmount: 25 },
  { id: '50', label: '$50', maxAmount: 50 },
  { id: '100', label: '$100', maxAmount: 100 },
];

// Budget arithmetic uses canonical amounts and integer cents. Unreadable legacy
// prices are not silently treated as free when a budget is selected.
function eventCostCents(event: EventItem): number | null {
  const canonical = eventPriceAmount(event);
  const label = event.price?.trim() || '';
  const fallback = /^free$/i.test(label) ? 0
    : /^\$?\d[\d,]*(?:\.\d{1,2})?$/.test(label) ? Number(label.replace(/[$,]/g, '')) : null;
  const amount = canonical ?? fallback;
  if (amount === null || !Number.isFinite(amount) || amount < 0) return null;
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function planSignature(events: EventItem[]): string {
  return JSON.stringify(events.map(event => [event.id, event.startsAt, event.endsAt,
    event.latitude, event.longitude, event.venue, event.address]));
}

function matchesPreferredCategory(event: EventItem, preferredCategories: string[]): boolean {
  if (!preferredCategories.length) return true;
  const normalized = preferredCategories.map(c => c.trim().toLowerCase()).filter(Boolean);
  if (!normalized.length) return true;

  const ev = event as EventItem & { category?: string; categories?: string[]; tags?: string[] };
  const eventCats = [
    ...(ev.categories ?? []),
    ...(ev.category ? [ev.category] : []),
    ...(ev.tags ?? []),
  ]
    .map(c => String(c).trim().toLowerCase())
    .filter(Boolean);

  return eventCats.some(itemCat =>
    normalized.some(pref => itemCat === pref || itemCat.includes(pref) || pref.includes(itemCat))
  );
}

// Coordinates current itinerary data, planning preferences, and travel checks.
export function ItineraryScreen({ events: plannedEvents, onOpenEvent }: { events: EventItem[]; onOpenEvent: (event: EventItem) => void }) {
  const { colors, isDark } = useTheme();
  const { preferences, loading: preferencesLoading, error: preferencesError, refreshPreferences } = usePreferences();
  const preferredCategories = Object.entries(preferences?.preferences.categories ?? {})
    .filter(([, enabled]) => enabled).map(([category]) => category);
  const [respectPreferences, setRespectPreferences] = useState(true);
  const [selectedBudgetId, setSelectedBudgetId] = useState('any');
  const [routeChecked, setRouteChecked] = useState(false);
  const [allFeasible, setAllFeasible] = useState(true);
  const [checkedSignature, setCheckedSignature] = useState('');
  useFocusEffect(useCallback(() => { void refreshPreferences(); }, [refreshPreferences]));
  const { events: globalEvents, isLoading, error, savedItineraries, saveItinerary, deleteItinerary,
    savedItinerariesLoading, savedItinerariesReady, savedItinerariesError, refreshSavedItineraries,
    setBulkRsvp, rememberEvents, attendingEventIds, selectionsReady, selectionsLoading, selectionsError, refreshSelections,
    refreshEvents, selectionsSavingEventIds } = useEvents();
  const [isSmartLoading, setIsSmartLoading] = useState(false);
  const [isSurpriseLoading, setIsSurpriseLoading] = useState(false);
  const [isSavingPlan, setIsSavingPlan] = useState(false); // Tracks in-flight save operation.
  const [activePlan, setActivePlan] = useState<EventItem[]>(plannedEvents);
  const [planGenerated, setPlanGenerated] = useState(false);
  const [planTitle, setPlanTitle] = useState('Attending Events');
  const [selectedDay, setSelectedDay] = useState('');
  const [surpriseDay, setSurpriseDay] = useState(localTodayKey);
  const [surpriseDayOpen, setSurpriseDayOpen] = useState(false);
  const [surpriseError, setSurpriseError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null); // Tracks which saved itinerary card is currently active.
  const [expandedSavedIds, setExpandedSavedIds] = useState<Record<string, boolean>>({}); // Tracks dropdown open/closed state per saved itinerary card.
  const [nameModalVisible, setNameModalVisible] = useState(false); // Controls itinerary naming modal.
  const [draftTitle, setDraftTitle] = useState(''); // Editable name input inside modal.
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isBulkRsvping, setIsBulkRsvping] = useState(false);
  const [isExportingCalendar, setIsExportingCalendar] = useState(false);
  const [isSharingPlan, setIsSharingPlan] = useState(false);
  const actionInFlight = useRef(false);
  const mounted = useRef(true);
  const generationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const surpriseRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; surpriseRequest.current?.abort(); if (generationTimer.current) clearTimeout(generationTimer.current); };
  }, []);

  // A selected day's last event can end while this screen remains open. Refresh
  // the local availability boundary without polling the API or changing RSVPs.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const instant = Date.now();
      setNow(instant);
      const boundaries = [...globalEvents, ...plannedEvents, ...activePlan]
        .map(event => Date.parse(event.endsAt)).filter(end => end > instant);
      if (boundaries.length) timer = setTimeout(tick, Math.min(60000, Math.max(1, Math.min(...boundaries) - instant + 1)));
    };
    tick();
    return () => { if (timer) clearTimeout(timer); };
  }, [globalEvents, plannedEvents, activePlan]);

  // Current server details take precedence over snapshots. A saved plan cannot
  // restore an ended/cancelled event that has left discovery.
  const currentById = new Map(globalEvents.map(event => [event.id, event]));
  const availablePlan = (items: EventItem[]) => items.flatMap(event => {
    const candidate = currentById.get(event.id) ?? ((isLoading || error) ? event : undefined);
    return candidate && isAvailableEvent(candidate, Math.max(now, Date.now())) ? [candidate] : [];
  });
  const savedOutings = availablePlan(plannedEvents);
  const attendingIds = new Set(attendingEventIds);
  const attendingOutings = savedOutings.filter(event => attendingIds.has(event.id));

  // Clear selection only after deletion has actually persisted successfully.
  useEffect(() => {
    if (!savedItinerariesReady) return;
    if (selectedSavedId && !savedItineraries.some(item => item.id === selectedSavedId)) setSelectedSavedId(null);
    setExpandedSavedIds(current => Object.fromEntries(Object.entries(current)
      .filter(([id]) => savedItineraries.some(item => item.id === id))));
  }, [savedItineraries, savedItinerariesReady, selectedSavedId]);

  // Strict chronological sort by full date and time
  const sortChronologically = (list: EventItem[]) => {
    return [...list].sort((a, b) => {
      const timeA = Date.parse(a.startsAt || `${a.date} ${a.time}`) || new Date(a.date).getTime() || 0;
      const timeB = Date.parse(b.startsAt || `${b.date} ${b.time}`) || new Date(b.date).getTime() || 0;
      return timeA - timeB;
    });
  };

  const selectedBudget = BUDGET_OPTIONS.find(option => option.id === selectedBudgetId) ?? BUDGET_OPTIONS[0];
  const applySmartConstraints = (pool: EventItem[]) => {
    let candidates = sortChronologically(pool.filter(event => isAvailableEvent(event)));
    if (respectPreferences && preferredCategories.length) candidates = candidates.filter(event => matchesPreferredCategory(event, preferredCategories));
    if (selectedBudget.maxAmount === null) return candidates;
    let remaining = Math.round(selectedBudget.maxAmount * 100);
    return candidates.filter(event => {
      const cents = eventCostCents(event);
      if (cents === null || cents > remaining) return false;
      remaining -= cents;
      return true;
    });
  };

  const commitGeneratedPlan = (outcome: Awaited<ReturnType<typeof evaluateSmartPlan>>, title: string, day = '') => {
    const current = outcome.events.filter(event => isAvailableEvent(event));
    rememberEvents(current);
    setActivePlan(current); setAllFeasible(outcome.allFeasible);
    setCheckedSignature(planSignature(current)); setRouteChecked(true);
    setPlanTitle(title); setSelectedSavedId(null); setPlanGenerated(true);
    setSelectedDay(day);
  };

  // Keep the incoming total budget and route policy, using current saved events.
  const handleGenerateSmartPlan = async () => {
    if (actionInFlight.current || isSmartLoading || isSurpriseLoading) return;
    const constrained = applySmartConstraints(availablePlan(plannedEvents));
    if (!constrained.length) {
      Alert.alert('No Matching Events', 'No saved events match your selected categories and budget. Try changing your choices or saving more events.');
      return;
    }
    actionInFlight.current = true; setIsSmartLoading(true);
    const controller = new AbortController(); surpriseRequest.current = controller;
    try {
      const outcome = await evaluateSmartPlan(constrained, MAPS_API_KEY, FEASIBILITY_POLICY, null, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      commitGeneratedPlan(outcome, selectedBudget.maxAmount === null ? 'Chronological Master Itinerary' : 'Smart Itinerary (' + selectedBudget.label + ')');
    } catch {
      if (mounted.current && !controller.signal.aborted) Alert.alert('Plan unavailable', 'Your itinerary could not be checked. Please try again.');
    } finally {
      actionInFlight.current = false;
      if (mounted.current) setIsSmartLoading(false);
    }
  };

  // The calendar confirms a venue date before a bounded sample is requested.
  // Smart Plan keeps its existing saved-outing input and generation behavior.
  const handleSurprisePlan = async (day: string) => {
    if (actionInFlight.current || isSmartLoading || isSurpriseLoading) return;
    if (parseDisplayDate(formatCalendarDate(day)) !== day) {
      setSurpriseError('Choose a valid calendar date.');
      return;
    }
    setSurpriseDay(day); setSurpriseError(null);
    actionInFlight.current = true; setIsSurpriseLoading(true);
    const controller = new AbortController(); surpriseRequest.current = controller;
    try {
      const sampled = await fetchSurpriseEvents(controller.signal, {
        categories: respectPreferences ? preferredCategories : [],
        maxPrice: selectedBudget.maxAmount ?? undefined, limit: 15, date: day,
      });
      if (!mounted.current || controller.signal.aborted) return;
      const constrained = applySmartConstraints(sampled.filter(event => eventDayKey(event) === day));
      if (!constrained.length) {
        setSurpriseError(`No events accepting registration match your choices on ${formatCalendarDate(day)}. Choose another day or adjust your preferences and budget.`);
        return;
      }
      const outcome = await generateSurprisePlan(constrained, MAPS_API_KEY, FEASIBILITY_POLICY, 4, null, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      if (!outcome.events.length) {
        setSurpriseError('These events are no longer available. Choose a date and try again.');
        return;
      }
      commitGeneratedPlan(outcome, selectedBudget.maxAmount === null ? 'AI Discovery Itinerary' : 'AI Discovery (' + selectedBudget.label + ')', day);
    } catch {
      if (mounted.current && !controller.signal.aborted) setSurpriseError('New outings could not be loaded or checked. Choose a date and try again.');
    } finally {
      actionInFlight.current = false;
      if (mounted.current) setIsSurpriseLoading(false);
    }
  };

  // Opens naming modal pre-filled with the current itinerary title.
  const openSaveModal = () => {
    if (actionInFlight.current || !savedItinerariesReady) return;
    setSaveError(null);
    setDraftTitle(planTitle); // Seed input with current plan title.
    setNameModalVisible(true); // Show modal.
  };

  // Persists current itinerary with the user-entered name.
  const handleConfirmSave = async () => {
    if (actionInFlight.current || !savedItinerariesReady) return;
    const listToSave = availablePlan(currentDisplayList);
    if (!listToSave.length) {
      setSaveError('These events have ended or are no longer available.');
      return;
    }
    setSaveError(null);
    actionInFlight.current = true;
    setIsSavingPlan(true);
    try {
      const finalName = draftTitle.trim() || planTitle; // Fallback to current title if blank.
      const saved = await saveItinerary(finalName, listToSave);
      if (saved && mounted.current) {
        setPlanTitle(saved.title); // Reflect saved name in active timeline header.
        setSelectedSavedId(saved.id); // Mark newly saved itinerary as active.
        setActivePlan(listToSave); setPlanGenerated(true);
        setNameModalVisible(false); // Close modal.
        Alert.alert('Itinerary Saved', `"${saved.title}" has been saved.`);
      }
    } finally {
      actionInFlight.current = false;
      if (mounted.current) setIsSavingPlan(false);
    }
  };

  // RSVP uses the shared writer, preserving QR issuance and check-in rules.
  const handleBulkRsvp = async (list: EventItem[]) => {
    if (actionInFlight.current || !selectionsReady || selectionsLoading) return;
    const ids = [...new Set(availablePlan(list).map(event => event.id))];
    if (!ids.length) {
      Alert.alert('No available events', 'These events have ended or are no longer available.');
      return;
    }
    actionInFlight.current = true;
    setIsBulkRsvping(true);
    try {
      const saved = await setBulkRsvp(ids, true);
      if (saved && mounted.current) Alert.alert('RSVP Updated', `Registered for ${ids.length} ${ids.length === 1 ? 'event' : 'events'}.`);
    } finally {
      actionInFlight.current = false;
      if (mounted.current) setIsBulkRsvping(false);
    }
  };

  // Share current schedules and venue details rather than stale saved snapshots.
  const handleShareItinerary = async (title: string, list: EventItem[]) => {
    if (actionInFlight.current) return;
    const current = availablePlan(list);
    if (!current.length) return;
    actionInFlight.current = true;
    setIsSharingPlan(true);
    const lines = current.map((event, index) => {
      const when = [event.date, event.time].filter(Boolean).join(' · ');
      const location = [event.venue, event.address || event.location].filter(Boolean).join(', ');
      return `${index + 1}. ${event.title}${when ? ` (${when})` : ''}${location ? ` @ ${location}` : ''}`;
    });
    try {
      await Share.share({ title: `${title} · NearMe`,
        message: `Check out my NearMe itinerary: ${title}\n\n${lines.join('\n')}\n\nPlanned with NearMe` });
    } catch {
      if (mounted.current) Alert.alert('Share Failed', 'Could not open the share sheet.');
    } finally {
      actionInFlight.current = false;
      if (mounted.current) setIsSharingPlan(false);
    }
  };

  // Export once and report partial results without claiming failed inserts saved.
  const handleAddToCalendar = async (list: EventItem[]) => {
    if (actionInFlight.current) return;
    const current = availablePlan(list);
    if (!current.length) {
      Alert.alert('No available events', 'These events have ended or are no longer available.');
      return;
    }
    actionInFlight.current = true;
    setIsExportingCalendar(true);
    try {
      const { addedCount, skippedCount } = await addEventsToCalendarAndOpen(current);
      if (!mounted.current) return;
      if (!addedCount) Alert.alert('No Scheduled Events', 'No available events could be added to your calendar.');
      else if (skippedCount) Alert.alert('Calendar partially updated', `${addedCount} added; ${skippedCount} could not be added. Please check your calendar before trying again.`);
    } catch {
      if (mounted.current) Alert.alert('Calendar Error', 'Your calendar could not be updated. Check calendar access in device settings and try again.');
    } finally {
      actionInFlight.current = false;
      if (mounted.current) setIsExportingCalendar(false);
    }
  };

  // Confirms and deletes a saved itinerary via context.
  const handleDeleteItinerary = (item: SavedItinerary) => {
    if (actionInFlight.current || !savedItinerariesReady) return;
    Alert.alert(
      'Delete Itinerary',
      `Delete "${item.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => { void deleteItinerary(item.id); },
        },
      ]
    );
  };

  // Toggles whether a saved itinerary card's event list dropdown is open.
  const toggleSavedDropdown = (id: string) => {
    setExpandedSavedIds(prev => ({ ...prev, [id]: !prev[id] })); // Flip expansion state for this itinerary ID.
  };

  // Resolves events belonging to a saved itinerary record.
  const resolveSavedEvents = (item: SavedItinerary): EventItem[] => {
    const snapshots = new Map((item.eventsSnapshot ?? []).map(event => [event.id, event]));
    return availablePlan(item.eventIds.flatMap(id => {
      const event = currentById.get(id) ?? snapshots.get(id);
      return event ? [event] : [];
    }));
  };

  // Displays the selected saved itinerary in the timeline view and highlights its card.
  const handleSelectSavedItinerary = (item: SavedItinerary) => {
    if (actionInFlight.current) return;
    setRouteChecked(false); setCheckedSignature(''); setAllFeasible(true);
    const resolvedEvents = resolveSavedEvents(item);
    setActivePlan(sortChronologically(resolvedEvents));
    setPlanTitle(item.title);
    setSelectedSavedId(item.id); // Highlight selected saved itinerary card.
    setPlanGenerated(true);
    setSelectedDay('');
  };

  // The ordinary view contains attending choices only. Generated/saved plans
  // retain their events, with one selectable event day visible at a time.
  const planPool = sortChronologically(planGenerated ? availablePlan(activePlan) : attendingOutings);
  const eventDays = [...new Set(planPool.map(eventDayKey).filter(Boolean))].sort();
  const displayDay = eventDays.includes(selectedDay) ? selectedDay : eventDays[0] || '';
  useEffect(() => { setSelectedDay(displayDay); }, [displayDay]);
  const currentDisplayList = planPool.filter(event => eventDayKey(event) === displayDay);
  const isBusyAction = isBulkRsvping || isSavingPlan || isExportingCalendar || isSharingPlan ||
    isSmartLoading || isSurpriseLoading || selectionsSavingEventIds.length > 0;

  const resetPlan = () => {
    if (actionInFlight.current) return;
    setRouteChecked(false); setCheckedSignature(''); setAllFeasible(true);
    setPlanGenerated(false); setActivePlan(attendingOutings); setSelectedDay('');
    setPlanTitle('Attending Events'); setSelectedSavedId(null);
  };

  const currentSignature = planSignature(planPool);
  const routeIsCurrent = routeChecked && checkedSignature === currentSignature;
  const mapsUrl = routeIsCurrent ? buildFullPlanMapsUrl(currentDisplayList, FEASIBILITY_POLICY.travelMode, null) : null;
  const hasSavedPreferences = preferredCategories.length > 0;

  // Group events by date string
  const groupedByDate = currentDisplayList.reduce((acc: { [key: string]: EventItem[] }, event) => {
    const eventDate = event.date || 'Upcoming Outings';
    if (!acc[eventDate]) acc[eventDate] = [];
    acc[eventDate].push(event);
    return acc;
  }, {});

  return (
    <ScrollView contentContainerStyle={[styles.content, { backgroundColor: colors.background }]} showsVerticalScrollIndicator={false}>
      <ScreenHeader
        title="My Itinerary"
        subtitle={planGenerated
          ? 'Explore your itinerary one event day at a time.'
          : `${attendingOutings.length} attending ${attendingOutings.length === 1 ? 'event' : 'events'}, shown one day at a time.`}
      />

      {/* Preserve the full assistant introduction alongside the itinerary actions. */}
      {(savedOutings.length > 0 || globalEvents.length > 0) && (
        <View style={[styles.assistantCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
          <View style={styles.assistantHeader}>
            <Ionicons name="sparkles" size={16} color={colors.primary} />
            <AppText style={[styles.assistantEyebrow, { color: colors.primary }]}>SMART ITINERARY ASSISTANT</AppText>
          </View>

          <AppText style={[styles.assistantTitle, { color: colors.text }]}>Find what's happening NearMe</AppText>
          <AppText style={[styles.assistantBody, { color: colors.muted }]}>
            Generate a smart chronological timeline from your saved items, or hit Surprise Me to choose a day and discover a local adventure. Use your saved preferences and budget limit to guide either plan.
          </AppText>

          {/* Budget Limit Selector */}
          <View style={styles.budgetSection}>
            <AppText style={[styles.selectorLabel, { color: colors.muted }]}>BUDGET LIMIT</AppText>
            <View style={styles.budgetRow}>
              {BUDGET_OPTIONS.map(option => {
                const isSelected = option.id === selectedBudgetId;
                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[
                      styles.budgetChip,
                      {
                        backgroundColor: isSelected ? colors.primary : colors.background,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                    activeOpacity={0.8}
                    disabled={isBusyAction}
                    accessibilityRole="button" accessibilityState={{ selected: isSelected, disabled: isBusyAction }}
                    onPress={() => setSelectedBudgetId(option.id)}
                  >
                    <AppText
                      style={[
                        styles.budgetChipText,
                        { color: isSelected ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {option.label}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Saved preferences are shared with Settings and first-login setup. */}
          {hasSavedPreferences && (
            <TouchableOpacity
              style={styles.prefToggleRow}
              activeOpacity={0.8}
              disabled={isBusyAction}
              accessibilityRole="checkbox" accessibilityState={{ checked: respectPreferences, disabled: isBusyAction }}
              onPress={() => setRespectPreferences(prev => !prev)}
            >
              <Ionicons
                name={respectPreferences ? 'checkbox' : 'square-outline'}
                size={18}
                color={respectPreferences ? colors.primary : colors.muted}
              />
              <AppText style={[styles.prefToggleText, { color: colors.text }]}>
                Use my preferences ({preferredCategories.join(', ')})
              </AppText>
            </TouchableOpacity>
          )}

          {preferencesError && <View>
            <FieldError message={preferencesError} />
            <TouchableOpacity accessibilityRole="button" onPress={() => { void refreshPreferences(); }} disabled={isBusyAction}>
              <AppText style={{ color: colors.primary }}>Retry preferences</AppText>
            </TouchableOpacity>
          </View>}

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: colors.primary }]}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Smart Plan: sort saved events in time order"
              onPress={() => { void handleGenerateSmartPlan(); }}
              disabled={isBusyAction || (respectPreferences && preferencesLoading && !preferences)}
            >
              {isSmartLoading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Ionicons name="flash" size={15} color="#FFFFFF" />
                  <AppText style={styles.primaryActionText}>Smart Plan</AppText>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.secondaryActionBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Surprise Me: choose a day to discover available events"
              onPress={() => {
                if (actionInFlight.current) return;
                setSurpriseError(null);
                setSurpriseDayOpen(true);
              }}
              disabled={isBusyAction || (respectPreferences && preferencesLoading && !preferences)}
            >
              {isSurpriseLoading ? (
                <ActivityIndicator color={colors.primary} size="small" />
              ) : (
                <>
                  <Ionicons name="dice-outline" size={16} color={colors.primary} />
                  <AppText style={[styles.secondaryActionText, { color: colors.primary }]}>Surprise Me!</AppText>
                </>
              )}
            </TouchableOpacity>
          </View>
          <FieldError message={surpriseError} />
          <EventDayPicker label="Surprise Me: choose a day" date={surpriseDay}
            open={surpriseDayOpen} onOpenChange={setSurpriseDayOpen}
            hideField disabled={isBusyAction}
            onDateChange={day => { void handleSurprisePlan(day); }} />
        </View>
      )}

      {savedItinerariesLoading && <ActivityIndicator color={colors.primary} style={styles.storageLoading} />}
      {savedItinerariesError && <View style={styles.storageNotice}>
        <FieldError message={savedItinerariesError} />
        {!savedItinerariesReady && <TouchableOpacity accessibilityRole="button" onPress={() => void refreshSavedItineraries()}>
          <AppText style={{ color: colors.primary }}>Retry saved itineraries</AppText>
        </TouchableOpacity>}
      </View>}

      <SavedItinerariesSection
        itineraries={savedItineraries} selectedId={selectedSavedId} expandedIds={expandedSavedIds}
        colors={colors} resolveEvents={resolveSavedEvents} sortEvents={sortChronologically}
        onSelect={handleSelectSavedItinerary} onToggleDropdown={toggleSavedDropdown}
        onDelete={handleDeleteItinerary} onOpenEvent={onOpenEvent}
        deleteDisabled={!savedItinerariesReady || isBusyAction}
      />

      {eventDays.length > 0 && <EventDayPicker label={planGenerated ? 'Itinerary day' : 'Attending day'}
        date={displayDay} allowedDates={eventDays} disabled={isBusyAction}
        onDateChange={setSelectedDay} />}
      {!planGenerated && (selectionsError || error) && <View style={styles.storageNotice}>
        <FieldError message={selectionsError || error} />
        <TouchableOpacity accessibilityRole="button" disabled={isBusyAction || selectionsLoading || isLoading}
          onPress={() => { void Promise.all([refreshSelections(), refreshEvents()]); }}>
          <AppText style={{ color: colors.primary }}>Reload attending events</AppText>
        </TouchableOpacity>
      </View>}

      {/* Timeline Section */}
      {currentDisplayList.length ? (
        <View style={styles.timelineContainer}>
          <View style={styles.timelineHeaderRow}>
            <View style={styles.statusDotLive} />
            <AppText variant="bodyMedium" color={colors.primary} style={styles.timelineHeaderLabel}>
              {planTitle.toUpperCase()}
            </AppText>
            {planGenerated && <TouchableOpacity accessibilityRole="button" onPress={resetPlan}>
              <AppText style={[styles.resetText, { color: colors.muted }]}>Reset View</AppText>
            </TouchableOpacity>}
          </View>

          <ItineraryActionBar
            disabled={isBusyAction} saveDisabled={savedItinerariesLoading || !savedItinerariesReady}
            rsvpDisabled={!selectionsReady || selectionsLoading}
            isBulkRsvping={isBulkRsvping} isExportingCalendar={isExportingCalendar} colors={colors}
            onBulkRsvp={() => { void handleBulkRsvp(currentDisplayList); }} onSave={openSaveModal}
            onShare={() => { void handleShareItinerary(planTitle, currentDisplayList); }}
            onAddToCalendar={() => { void handleAddToCalendar(currentDisplayList); }}
          />

          {mapsUrl && (
            <TouchableOpacity
              style={[styles.mapsButton, { backgroundColor: colors.surface, borderColor: colors.primary }]}
              activeOpacity={0.85}
              accessibilityRole="button"
              onPress={() => {
                void Linking.openURL(mapsUrl).catch(() => {
                  Alert.alert('Maps Error', 'Could not open Google Maps.');
                });
              }}
            >
              <Ionicons name="navigate-outline" size={16} color={colors.primary} />
              <AppText style={[styles.mapsButtonText, { color: colors.primary }]}>
                {allFeasible ? 'View Day in Maps' : 'View Day in Maps (Check Travel Times)'}
              </AppText>
            </TouchableOpacity>
          )}

          {Object.entries(groupedByDate).map(([dateStr, dateEvents]) => (
            <View key={dateStr} style={styles.dateSection}>
              {/* Premium Date Header Banner */}
              <View style={[styles.dateBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={[styles.dateIconBox, { backgroundColor: colors.primary }]}>
                  <Ionicons name="calendar" size={14} color="#FFFFFF" />
                </View>
                <AppText style={[styles.dateBannerText, { color: colors.text }]}>{dateStr}</AppText>
                <View style={[styles.eventCountPill, { backgroundColor: isDark ? '#2D3748' : '#F1F5F9' }]}>
                  <AppText style={[styles.eventCountText, { color: colors.primary }]}>
                    {dateEvents.length} {dateEvents.length === 1 ? 'Event' : 'Events'}
                  </AppText>
                </View>
              </View>

              {dateEvents.map((event, index, arr) => (
                <View key={event.id} style={styles.row}>
                  <View style={styles.timeline}>
                    <View style={[styles.dot, { backgroundColor: colors.primary }]} />
                    {index < arr.length - 1 && <View style={[styles.line, { backgroundColor: colors.border }]} />}
                  </View>
                  <View style={styles.eventWrapper}>
                    <View style={styles.timeBadgeRow}>
                      <Ionicons name="time" size={13} color={colors.primary} />
                      <AppText style={[styles.time, { color: colors.primary }]}>{event.time}</AppText>
                    </View>
                    <EventCard event={event} horizontal onPress={() => onOpenEvent(event)} />
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : !planGenerated && (isLoading || selectionsLoading) ? (
        <ActivityIndicator color={colors.primary} accessibilityLabel="Loading attending events" />
      ) : (
        <View style={styles.emptyContainer}>
          <View style={[styles.emptyIconCircle, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="map-outline" size={32} color={colors.primary} />
          </View>
          <AppText variant="bodyLarge" style={[styles.emptyTitle, { color: colors.text }]}>
            Your itinerary is clear
          </AppText>
          <AppText variant="bodyMedium" color={colors.muted} style={styles.emptyText}>
            Mark an event as attending to see your day here, or tap "Surprise Me!" to choose a discovery date.
          </AppText>
          {planGenerated && <TouchableOpacity accessibilityRole="button" onPress={resetPlan}>
            <AppText style={[styles.resetText, { color: colors.primary }]}>Reset View</AppText>
          </TouchableOpacity>}
        </View>
      )}

      <SaveItineraryModal
        visible={nameModalVisible} value={draftTitle} isSaving={isSavingPlan} colors={colors}
        error={saveError || savedItinerariesError} canSave={savedItinerariesReady}
        onChangeText={setDraftTitle} onCancel={() => { if (!actionInFlight.current) setNameModalVisible(false); }}
        onConfirm={() => { void handleConfirmSave(); }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  storageLoading: { marginBottom: 8 },
  storageNotice: { marginBottom: 10 },
  resetText: { fontSize: 11, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 24, flexGrow: 1 },
  assistantCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 22 },
  assistantHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  assistantEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  assistantTitle: { fontSize: 13, fontWeight: '800', marginBottom: 3 },
  assistantBody: { fontSize: 12, lineHeight: 17, marginBottom: 12 },
  budgetSection: { marginBottom: 12 },
  selectorLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6 },
  budgetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  budgetChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  budgetChipText: { fontSize: 12, fontWeight: '700' },
  prefToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  prefToggleText: { fontSize: 12, fontWeight: '600', flex: 1 },
  actionRow: { flexDirection: 'row', gap: 10 },
  primaryActionBtn: { flex: 1, height: 42, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  primaryActionText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  secondaryActionBtn: { flex: 1, height: 42, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  secondaryActionText: { fontWeight: '800', fontSize: 13 },
  timelineContainer: { marginTop: 4 },
  timelineHeaderRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 16 },
  statusDotLive: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981' },
  timelineHeaderLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, flex: 1 },
  mapsButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, borderRadius: 10, borderWidth: 1, marginBottom: 14 },
  mapsButtonText: { fontSize: 12, fontWeight: '800' },
  dateSection: { marginBottom: 20 },
  dateBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, marginBottom: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 4, elevation: 1 },
  dateIconBox: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  dateBannerText: { fontSize: 13, fontWeight: '900', flex: 1 },
  eventCountPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  eventCountText: { fontSize: 11, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 14, marginBottom: 4 },
  timeline: { width: 16, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 14, borderWidth: 2, borderColor: '#FFFFFF' },
  line: { width: 2.5, flex: 1, marginTop: 6, marginBottom: -6 },
  eventWrapper: { flex: 1, marginBottom: 14 },
  timeBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6, marginTop: 10 },
  time: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 20 },
  emptyIconCircle: { width: 64, height: 64, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyTitle: { fontWeight: '900', fontSize: 18, marginBottom: 6 },
  emptyText: { lineHeight: 20, textAlign: 'center' },
});
