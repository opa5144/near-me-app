import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { EventItem } from '../../data/events';
import { EventCard } from '../../components/EventCard';
import { ScreenHeader } from '../../components/ScreenHeader';
import { AppText } from '../../components/AppText';
import { FieldError } from '../../components/FieldError';
import { EventDayPicker } from '../../components/EventDayPicker';
import { ItineraryActionBar } from '../../components/ItineraryActionBar';
import { SaveItineraryModal } from '../../components/SaveItineraryModal';
import { SavedItinerariesSection } from '../../components/SavedItinerariesSection';
import { useTheme } from '../../context/ThemeContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useEvents } from '../../context/EventsContext';
import type { SavedItinerary } from '../../context/EventsContext';
import { addEventsToCalendarAndOpen } from '../../utils/eventCalendar';
import { eventDayKey, localTodayKey } from '../../utils/eventDay';
import { isAvailableEvent } from '../../utils/eventAvailability';
import { BUDGET_OPTIONS } from '../../utils/surprisePlanning';
import { useTabScrollToTop } from '../../utils/useTabScrollToTop';

type Props = {
  events: EventItem[];
  onOpenEvent: (event: EventItem) => void;
  onOpenSurprise: (options: { budgetId: string; respectPreferences: boolean }) => void;
  dayRequest?: { day: string; requestId: number };
};
type Scope = 'day' | 'saved';
type PendingAction = { kind: 'share' | 'calendar' | 'rsvp' | 'save'; scope: Scope } | null;

function chronological(events: EventItem[]): EventItem[] {
  return [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
}

// The main timeline always shows the user's actual attending registrations.
// Discovery drafts live on their own screen and saved itineraries stay separate.
export function ItineraryScreen({ events: plannedEvents, onOpenEvent, onOpenSurprise, dayRequest }: Props) {
  const { colors } = useTheme();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useTabScrollToTop(scroll);
  const { preferences, loading: preferencesLoading, error: preferencesError, refreshPreferences } = usePreferences();
  const { events, isLoading, error, attendingEventIds, selectionsReady, selectionsLoading,
    selectionsSavingEventIds, selectionsError, refreshSelections, refreshEvents,
    savedItineraries, savedItinerariesLoading, savedItinerariesReady, savedItinerariesError,
    refreshSavedItineraries, saveItinerary, deleteItinerary, setBulkRsvp } = useEvents();
  const [respectPreferences, setRespectPreferences] = useState(true);
  const [budgetId, setBudgetId] = useState('any');
  const [selectedDay, setSelectedDay] = useState('');
  const [now, setNow] = useState(Date.now());
  const [dayError, setDayError] = useState<string | null>(null);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [selectedSavedDay, setSelectedSavedDay] = useState('');
  const [expandedSavedIds, setExpandedSavedIds] = useState<Record<string, boolean>>({});
  const [nameModalVisible, setNameModalVisible] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const actionInFlight = useRef(false);
  const mounted = useRef(true);
  const consumedDayRequest = useRef<number | null>(null);
  const saveTarget = useRef<{ title: string; events: EventItem[] } | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useFocusEffect(useCallback(() => { void refreshPreferences(); }, [refreshPreferences]));

  // Recompute at event ends and midnight even if the screen remains open.
  // This is local clock handling, without polling the server or changing RSVPs.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const instant = Date.now();
      setNow(instant);
      const midnight = new Date(instant); midnight.setHours(24, 0, 0, 0);
      const boundaries = [...events, ...plannedEvents].map(event => Date.parse(event.endsAt)).filter(end => end > instant);
      timer = setTimeout(tick, Math.min(60000, midnight.getTime() - instant + 1,
        boundaries.length ? Math.max(1, Math.min(...boundaries) - instant + 1) : 60000));
    };
    tick();
    return () => { if (timer) clearTimeout(timer); };
  }, [events, plannedEvents]);

  const today = localTodayKey();
  const currentById = new Map(events.map(event => [event.id, event]));
  const availablePlan = (items: EventItem[]) => items.flatMap(item => {
    const event = currentById.get(item.id) ?? ((isLoading || error) ? item : undefined);
    return event && isAvailableEvent(event, Math.max(now, Date.now())) && eventDayKey(event) >= today ? [event] : [];
  });
  const attendingIds = new Set(attendingEventIds);
  const attendingEvents = chronological(availablePlan(plannedEvents).filter(event => attendingIds.has(event.id)));
  const eventDays = [...new Set(attendingEvents.map(eventDayKey))].filter(Boolean).sort();
  const displayDay = eventDays.includes(selectedDay) ? selectedDay : eventDays[0] || '';
  const dayEvents = attendingEvents.filter(event => eventDayKey(event) === displayDay);
  const preferredCategories = Object.entries(preferences?.preferences.categories ?? {})
    .filter(([, enabled]) => enabled).map(([category]) => category);
  const isBusy = Boolean(pendingAction) || selectionsSavingEventIds.length > 0;

  // Attend in the discovery screen returns an explicit day request. Consume it
  // once, allowing a later manual calendar selection to remain unchanged.
  useEffect(() => {
    if (!dayRequest || consumedDayRequest.current === dayRequest.requestId) return;
    consumedDayRequest.current = dayRequest.requestId;
    if (dayRequest.day >= localTodayKey()) setSelectedDay(dayRequest.day);
  }, [dayRequest?.day, dayRequest?.requestId]);

  useEffect(() => {
    if (!savedItinerariesReady) return;
    if (selectedSavedId && !savedItineraries.some(item => item.id === selectedSavedId)) setSelectedSavedId(null);
    setExpandedSavedIds(current => Object.fromEntries(Object.entries(current)
      .filter(([id]) => savedItineraries.some(item => item.id === id))));
  }, [savedItineraries, savedItinerariesReady, selectedSavedId]);

  const resolveSavedEvents = (item: SavedItinerary): EventItem[] => {
    const snapshots = new Map((item.eventsSnapshot ?? []).map(event => [event.id, event]));
    return availablePlan(item.eventIds.flatMap(id => {
      const event = currentById.get(id) ?? snapshots.get(id);
      return event ? [event] : [];
    }));
  };
  const selectedSaved = savedItineraries.find(item => item.id === selectedSavedId);
  const savedEvents = selectedSaved ? chronological(resolveSavedEvents(selectedSaved)) : [];
  const savedDays = [...new Set(savedEvents.map(eventDayKey))].filter(Boolean).sort();
  const savedDay = savedDays.includes(selectedSavedDay) ? selectedSavedDay : savedDays[0] || '';
  const savedDayEvents = savedEvents.filter(event => eventDayKey(event) === savedDay);
  const reportError = (scope: Scope, message: string | null) => scope === 'day' ? setDayError(message) : setSavedError(message);

  const sharePlan = async (title: string, list: EventItem[], scope: Scope) => {
    if (actionInFlight.current) return;
    const current = chronological(availablePlan(list));
    if (!current.length) { reportError(scope, 'There are no available events to share for this day.'); return; }
    actionInFlight.current = true; setPendingAction({ kind: 'share', scope }); reportError(scope, null);
    try {
      const lines = current.map((event, index) => `${index + 1}. ${event.title} (${event.date} - ${event.time}) @ ${[event.venue, event.address || event.location].filter(Boolean).join(', ')}`);
      await Share.share({ title: `${title} - NearMe`, message: `${title}\n\n${lines.join('\n')}\n\nPlanned with NearMe` });
    } catch { if (mounted.current) reportError(scope, 'Could not open the share sheet. Please try again.'); }
    finally { actionInFlight.current = false; if (mounted.current) setPendingAction(null); }
  };

  const exportCalendar = async (list: EventItem[], scope: Scope) => {
    if (actionInFlight.current) return;
    const current = availablePlan(list);
    if (!current.length) { reportError(scope, 'There are no available events to add for this day.'); return; }
    actionInFlight.current = true; setPendingAction({ kind: 'calendar', scope }); reportError(scope, null);
    try {
      const { addedCount, skippedCount } = await addEventsToCalendarAndOpen(current);
      if (!mounted.current) return;
      if (!addedCount) reportError(scope, 'No events could be added. Check calendar access and try again.');
      else if (skippedCount) reportError(scope, `${addedCount} added; ${skippedCount} could not be added. Check your calendar before retrying.`);
    } catch { if (mounted.current) reportError(scope, 'Could not update your calendar. Check calendar access and try again.'); }
    finally { actionInFlight.current = false; if (mounted.current) setPendingAction(null); }
  };

  const attendSavedDay = async () => {
    if (actionInFlight.current || !selectionsReady || selectionsLoading) return;
    const ids = [...new Set(availablePlan(savedDayEvents).map(event => event.id))].filter(id => !attendingIds.has(id));
    if (!ids.length) { setSavedError('These events are already in your attending list or are no longer available.'); return; }
    actionInFlight.current = true; setPendingAction({ kind: 'rsvp', scope: 'saved' }); setSavedError(null);
    try {
      const saved = await setBulkRsvp(ids, true);
      if (mounted.current && !saved) setSavedError('Some registrations could not be saved. Check your attending list before retrying.');
    } catch { if (mounted.current) setSavedError('Registration was interrupted. Reload your attending events before retrying.'); }
    finally { actionInFlight.current = false; if (mounted.current) setPendingAction(null); }
  };

  const openSaveModal = () => {
    if (actionInFlight.current || !savedItinerariesReady || !selectedSaved) return;
    saveTarget.current = { title: selectedSaved.title, events: savedDayEvents };
    setSavedError(null); setDraftTitle(selectedSaved.title); setNameModalVisible(true);
  };
  const confirmSave = async () => {
    if (actionInFlight.current || !savedItinerariesReady || !saveTarget.current) return;
    const list = availablePlan(saveTarget.current.events);
    if (!list.length) { setSavedError('These events have ended or are no longer available.'); return; }
    actionInFlight.current = true; setPendingAction({ kind: 'save', scope: 'saved' }); setSavedError(null);
    try {
      const saved = await saveItinerary(draftTitle.trim() || saveTarget.current.title, list);
      if (saved && mounted.current) { setSelectedSavedId(saved.id); setSelectedSavedDay(eventDayKey(list[0])); setNameModalVisible(false); }
    } catch { if (mounted.current) setSavedError('This itinerary could not be saved. Please try again.'); }
    finally { actionInFlight.current = false; if (mounted.current) setPendingAction(null); }
  };
  const confirmDelete = (item: SavedItinerary) => {
    if (actionInFlight.current || !savedItinerariesReady) return;
    Alert.alert('Delete Itinerary', `Delete "${item.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void deleteItinerary(item.id); } },
    ]);
  };

  return <ScrollView ref={scroll} contentContainerStyle={[styles.content, { backgroundColor: colors.background }]} showsVerticalScrollIndicator={false}>
    <ScreenHeader title="My Itinerary" subtitle="Your attending events, one day at a time." />
    <View style={[styles.assistantCard, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
      <View style={styles.assistantHeader}>
        <Ionicons name="sparkles" size={16} color={colors.primary} />
        <AppText style={[styles.assistantEyebrow, { color: colors.primary }]}>SMART ITINERARY ASSISTANT</AppText>
      </View>
      <AppText style={[styles.assistantTitle, { color: colors.text }]}>Find what's happening NearMe</AppText>
      <AppText style={[styles.assistantBody, { color: colors.muted }]}>Choose a day with Surprise Me! to discover a local adventure. Use your preferences and budget to guide your plan.</AppText>
      <AppText style={[styles.selectorLabel, { color: colors.muted }]}>BUDGET LIMIT</AppText>
      <View style={styles.budgetRow}>
        {BUDGET_OPTIONS.map(option => <TouchableOpacity key={option.id} accessibilityRole="button"
          accessibilityState={{ selected: budgetId === option.id, disabled: isBusy }} disabled={isBusy}
          onPress={() => setBudgetId(option.id)} style={[styles.budgetChip, {
            backgroundColor: budgetId === option.id ? colors.primary : colors.background,
            borderColor: budgetId === option.id ? colors.primary : colors.controlBorder,
          }]}>
          <AppText style={[styles.budgetChipText, { color: budgetId === option.id ? colors.onPrimary : colors.text }]}>{option.label}</AppText>
        </TouchableOpacity>)}
      </View>
      {preferredCategories.length > 0 && <TouchableOpacity accessibilityRole="checkbox"
        accessibilityState={{ checked: respectPreferences, disabled: isBusy }} disabled={isBusy}
        onPress={() => setRespectPreferences(value => !value)} style={styles.prefRow}>
        <Ionicons name={respectPreferences ? 'checkbox' : 'square-outline'} size={18} color={colors.primary} />
        <AppText style={[styles.prefText, { color: colors.text }]}>Use my preferences ({preferredCategories.join(', ')})</AppText>
      </TouchableOpacity>}
      <FieldError message={preferencesError} />
      {preferencesError && <TouchableOpacity accessibilityRole="button" disabled={isBusy} onPress={() => { void refreshPreferences(); }}>
        <AppText style={{ color: colors.primary }}>Retry preferences</AppText>
      </TouchableOpacity>}
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Surprise Me: create a plan for a day"
        accessibilityState={{ disabled: isBusy || (respectPreferences && preferencesLoading && !preferences) }}
        disabled={isBusy || (respectPreferences && preferencesLoading && !preferences)}
        onPress={() => onOpenSurprise({ budgetId, respectPreferences })}
        style={[styles.surpriseButton, { backgroundColor: colors.primary }, isBusy && styles.disabled]}>
        <Ionicons name="dice-outline" size={18} color={colors.onPrimary} />
        <AppText style={[styles.surpriseText, { color: colors.onPrimary }]}>Surprise Me!</AppText>
      </TouchableOpacity>
    </View>

    <View style={styles.dayToolbar}>
      <View style={styles.dayPicker}>
        <EventDayPicker label="Attending Day" date={displayDay} allowedDates={eventDays} minimumDate={today}
          disabled={isBusy || !eventDays.length} emptyLabel="No attending days" onDateChange={date => { setSelectedDay(date); setDayError(null); }} />
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share attending events for this day"
        accessibilityState={{ disabled: isBusy || !dayEvents.length }} disabled={isBusy || !dayEvents.length}
        onPress={() => { void sharePlan('My Attending Day', dayEvents, 'day'); }} style={[styles.dayAction, (isBusy || !dayEvents.length) && styles.disabled]}>
        {pendingAction?.scope === 'day' && pendingAction.kind === 'share' ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="share-outline" size={21} color={colors.primary} />}
        <AppText style={[styles.dayActionLabel, { color: colors.primary }]}>Share</AppText>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add attending events for this day to calendar"
        accessibilityState={{ disabled: isBusy || !dayEvents.length }} disabled={isBusy || !dayEvents.length}
        onPress={() => { void exportCalendar(dayEvents, 'day'); }} style={[styles.dayAction, (isBusy || !dayEvents.length) && styles.disabled]}>
        {pendingAction?.scope === 'day' && pendingAction.kind === 'calendar' ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="calendar-outline" size={21} color={colors.primary} />}
        <AppText style={[styles.dayActionLabel, { color: colors.primary }]}>Calendar</AppText>
      </TouchableOpacity>
    </View>
    <FieldError message={dayError || selectionsError || error} />
    {(selectionsError || error) && <TouchableOpacity accessibilityRole="button" disabled={isBusy || selectionsLoading || isLoading}
      onPress={() => { void Promise.all([refreshSelections(), refreshEvents()]); }}>
      <AppText style={{ color: colors.primary }}>Reload attending events</AppText>
    </TouchableOpacity>}
    <View style={styles.events}>
      {dayEvents.map(event => <EventCard key={event.id} event={event} horizontal onPress={() => onOpenEvent(event)} />)}
      {!dayEvents.length && (isLoading || selectionsLoading) && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading attending events" />}
      {!dayEvents.length && !isLoading && !selectionsLoading && <AppText color={colors.muted} style={styles.emptyText}>No attending events from today onward. Choose Surprise Me! to find a day out.</AppText>}
    </View>

    {/* Saved itineraries keep their own controls, below the designated day list. */}
    <View style={styles.savedSection}>
      {savedItinerariesLoading && <ActivityIndicator color={colors.primary} />}
      <FieldError message={savedItinerariesError} />
      {savedItinerariesError && <TouchableOpacity accessibilityRole="button" disabled={isBusy} onPress={() => { void refreshSavedItineraries(); }}>
        <AppText style={{ color: colors.primary }}>Retry saved itineraries</AppText>
      </TouchableOpacity>}
      <SavedItinerariesSection itineraries={savedItineraries} selectedId={selectedSavedId} expandedIds={expandedSavedIds}
        colors={colors} resolveEvents={resolveSavedEvents} sortEvents={chronological}
        onSelect={item => { if (!actionInFlight.current) { setSelectedSavedId(item.id); setSelectedSavedDay(''); setSavedError(null); } }}
        onToggleDropdown={id => setExpandedSavedIds(current => ({ ...current, [id]: !current[id] }))}
        onDelete={confirmDelete} onOpenEvent={onOpenEvent} deleteDisabled={!savedItinerariesReady || isBusy} />
      {selectedSaved && <View style={styles.savedDetails}>
        <View style={styles.savedHeading}>
          <AppText style={[styles.savedTitle, { color: colors.text }]}>{selectedSaved.title}</AppText>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close selected saved itinerary" disabled={isBusy} onPress={() => setSelectedSavedId(null)}>
            <AppText style={{ color: colors.primary }}>Close</AppText>
          </TouchableOpacity>
        </View>
        <EventDayPicker label="Saved itinerary day" date={savedDay} allowedDates={savedDays} minimumDate={today}
          disabled={isBusy || !savedDays.length} emptyLabel="No upcoming days" onDateChange={setSelectedSavedDay} />
        <ItineraryActionBar disabled={isBusy || !savedDayEvents.length} saveDisabled={!savedItinerariesReady || savedItinerariesLoading}
          rsvpDisabled={!selectionsReady || selectionsLoading} colors={colors}
          isBulkRsvping={pendingAction?.kind === 'rsvp'} isExportingCalendar={pendingAction?.kind === 'calendar'}
          onBulkRsvp={() => { void attendSavedDay(); }} onSave={openSaveModal}
          onShare={() => { void sharePlan(selectedSaved.title, savedDayEvents, 'saved'); }}
          onAddToCalendar={() => { void exportCalendar(savedDayEvents, 'saved'); }} />
        <FieldError message={savedError} />
        {savedDayEvents.map(event => <EventCard key={event.id} event={event} horizontal onPress={() => onOpenEvent(event)} />)}
        {!savedDayEvents.length && <AppText color={colors.muted} style={styles.emptyText}>This saved itinerary has no available events from today onward.</AppText>}
      </View>}
    </View>
    <SaveItineraryModal visible={nameModalVisible} value={draftTitle} isSaving={pendingAction?.kind === 'save'}
      colors={colors} error={savedError || savedItinerariesError} canSave={savedItinerariesReady}
      onChangeText={setDraftTitle} onCancel={() => { if (!actionInFlight.current) setNameModalVisible(false); }}
      onConfirm={() => { void confirmSave(); }} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 24, flexGrow: 1 },
  assistantCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 16 },
  assistantHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  assistantEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  assistantTitle: { fontSize: 13, fontWeight: '800', marginBottom: 3 },
  assistantBody: { fontSize: 12, lineHeight: 17, marginBottom: 12 },
  selectorLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6 },
  budgetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  budgetChip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, minHeight: 36, justifyContent: 'center' },
  budgetChipText: { fontSize: 12, fontWeight: '700' },
  prefRow: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 44, marginBottom: 8 },
  prefText: { flex: 1, fontSize: 12, fontWeight: '600' },
  surpriseButton: { width: '100%', minHeight: 46, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
  surpriseText: { fontSize: 14, fontWeight: '800' },
  dayToolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  dayPicker: { flex: 1, minWidth: 0, marginBottom: -14 },
  dayAction: { minWidth: 46, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 3 },
  dayActionLabel: { fontSize: 10, fontWeight: '700' },
  events: { gap: 8 },
  emptyText: { fontSize: 12, lineHeight: 18, paddingVertical: 8 },
  savedSection: { marginTop: 18, gap: 8 },
  savedDetails: { gap: 8 },
  savedHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  savedTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.5 },
});
