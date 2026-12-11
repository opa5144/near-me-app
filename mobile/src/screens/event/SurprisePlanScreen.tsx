import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AccessibleCalendar as Calendar } from '../../components/AccessibleCalendar';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchEventsByIds } from '../../api/eventDiscovery';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { EventCard } from '../../components/EventCard';
import { FieldError } from '../../components/FieldError';
import { SaveItineraryModal } from '../../components/SaveItineraryModal';
import { SwipeToRemoveEvent } from '../../components/SwipeToRemoveEvent';
import { useEvents } from '../../context/EventsContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useTheme } from '../../context/ThemeContext';
import type { EventItem } from '../../data/events';
import { formatCalendarDate } from '../../utils/dateFormat';
import { isAvailableEvent } from '../../utils/eventAvailability';
import { eventDayKey, localTodayKey } from '../../utils/eventDay';
import { buildFullPlanMapsUrl } from '../../utils/routeFeasibility';
import { BUDGET_OPTIONS, buildSurpriseDayPlan, eventCostCents, FEASIBILITY_POLICY } from '../../utils/surprisePlanning';
import type { PlanConstraints } from '../../utils/surprisePlanning';

type Props = {
  budgetId?: string;
  respectPreferences?: boolean;
  onBack: () => void;
  onOpenEvent: (event: EventItem) => void;
  onAttended: (day: string) => void;
};

function registrationOpen(event: EventItem, instant = Date.now()) {
  const closes = Date.parse(event.registrationClosesAt || event.endsAt);
  return isAvailableEvent(event, instant) && Number.isFinite(closes) && closes > instant;
}

// This route stays mounted beneath EventDetails, preserving the chosen day and
// draft removals. Preview generation and removing rows never change attendance.
export function SurprisePlanScreen({ budgetId = 'any', respectPreferences = true, onBack, onOpenEvent, onAttended }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { preferences, loading: preferencesLoading, error: preferencesError, refreshPreferences } = usePreferences();
  const { attendingEventIds, selectionsReady, selectionsLoading, selectionsSavingEventIds, selectionsError,
    refreshSelections, refreshEvents, rememberEvents, setBulkRsvp, saveItinerary, savedItinerariesReady,
    savedItinerariesLoading, savedItinerariesError } = useEvents();
  const [day, setDay] = useState(localTodayKey);
  const [month, setMonth] = useState(localTodayKey);
  const [constraints, setConstraints] = useState<PlanConstraints | null>(null);
  const [draft, setDraft] = useState<EventItem[]>([]);
  const [generating, setGenerating] = useState(false);
  const [reroll, setReroll] = useState(0);
  const [planError, setPlanError] = useState<string | null>(null);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [attendError, setAttendError] = useState<string | null>(null);
  const [attending, setAttending] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [nameOpen, setNameOpen] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const alive = useRef(true);
  const version = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const draftRef = useRef(draft);
  const operation = useRef(false);
  const selectionRef = useRef(attendingEventIds);
  selectionRef.current = attendingEventIds;
  const callbacks = useRef({ refreshSelections, refreshEvents, rememberEvents });
  callbacks.current = { refreshSelections, refreshEvents, rememberEvents };
  const today = localTodayKey();
  const busy = attending || saving;

  const replaceDraft = useCallback((events: EventItem[]) => { draftRef.current = events; setDraft(events); }, []);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; ++version.current; pending.current?.abort(); };
  }, []);

  // Snapshot the opening choices once preferences have loaded. Returning from
  // details or refreshing shared state must not regenerate a customized draft.
  useEffect(() => {
    if (constraints || respectPreferences && !preferences) return;
    setConstraints({ budgetId, respectPreferences,
      preferredCategories: Object.entries(preferences?.preferences.categories ?? {})
        .filter(([, enabled]) => enabled).map(([category]) => category) });
  }, [constraints, budgetId, respectPreferences, preferences]);

  useEffect(() => {
    if (!constraints || day < localTodayKey()) return;
    const current = ++version.current;
    const controller = new AbortController();
    pending.current?.abort(); pending.current = controller;
    setGenerating(true); setPlanError(null); setMapsError(null); setAttendError(null); replaceDraft([]);
    void buildSurpriseDayPlan(day, constraints, controller.signal)
      .then(outcome => {
        if (!alive.current || current !== version.current || controller.signal.aborted) return;
        replaceDraft(outcome.events); callbacks.current.rememberEvents(outcome.events);
        if (!outcome.events.length) setPlanError(`No events accepting registration match your choices on ${formatCalendarDate(day)}. Choose another day or change your budget and preferences.`);
      })
      .catch(() => {
        if (alive.current && current === version.current && !controller.signal.aborted) {
          setPlanError('The plan could not be generated. Check your connection and try again.');
        }
      })
      .finally(() => { if (alive.current && current === version.current) setGenerating(false); });
    return () => controller.abort();
  }, [day, constraints, reroll, replaceDraft]);

  // Refresh an existing draft on return from details without restoring removed
  // IDs. An older response cannot replace a newer generated or edited draft.
  useFocusEffect(useCallback(() => {
    let active = true;
    const controller = new AbortController();
    void callbacks.current.refreshSelections(false, true);
    const current = version.current;
    const ids = draftRef.current.map(event => event.id);
    if (ids.length) void fetchEventsByIds(ids, controller.signal).then(events => {
      if (!active || !alive.current || current !== version.current || operation.current) return;
      const fresh = new Map(events.map(event => [event.id, event]));
      const remaining = draftRef.current.flatMap(event => {
        const candidate = fresh.get(event.id);
        return candidate && eventDayKey(candidate) === day ? [candidate] : [];
      });
      replaceDraft(remaining); callbacks.current.rememberEvents(remaining);
    }).catch(() => {
      if (active && current === version.current && !controller.signal.aborted) setPlanError('Event updates could not be loaded. Attend will check availability again.');
    });
    const back = BackHandler.addEventListener('hardwareBackPress', () => operation.current);
    return () => { active = false; controller.abort(); back.remove(); };
  }, [day, replaceDraft]));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const instant = Date.now(); setNow(instant);
      const boundaries = draft.flatMap(event => [Date.parse(event.endsAt), Date.parse(event.registrationClosesAt || event.endsAt)])
        .filter(value => value > instant);
      timer = setTimeout(tick, boundaries.length ? Math.min(60000, Math.max(1, Math.min(...boundaries) - instant + 1)) : 60000);
    };
    tick();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') setNow(Date.now()); });
    return () => { if (timer) clearTimeout(timer); listener.remove(); };
  }, [draft]);
  useEffect(() => {
    if (day < today && !busy) { setDay(today); setMonth(today); }
  }, [today, day, busy]);

  const visible = draft.filter(event => day >= today && eventDayKey(event) === day && isAvailableEvent(event, Math.max(now, Date.now())));
  const owned = new Set(attendingEventIds);
  const eligible = visible.filter(event => !owned.has(event.id) && registrationOpen(event, Math.max(now, Date.now())));
  const allOwned = visible.length > 0 && visible.every(event => owned.has(event.id));
  const selectionBusy = selectionsLoading || selectionsSavingEventIds.length > 0;
  const totalCents = visible.reduce<number | null>((sum, event) => {
    const cents = eventCostCents(event);
    return sum === null || cents === null ? null : sum + cents;
  }, 0);
  const mapsUrl = buildFullPlanMapsUrl(visible, FEASIBILITY_POLICY.travelMode);

  const attend = async () => {
    if (operation.current || generating || selectionBusy || !selectionsReady || !visible.length || day < localTodayKey()) return;
    operation.current = true; setAttending(true); setAttendError(null);
    try {
      // Re-read the remaining IDs immediately before registering. Never restore
      // removed rows, and never send a cancellation or actual check-in update.
      const fresh = await fetchEventsByIds(visible.map(event => event.id));
      if (!alive.current) return;
      if (day < localTodayKey()) {
        setAttendError('That day has passed. Choose today or a future day.');
        return;
      }
      const byId = new Map(fresh.map(event => [event.id, event]));
      const current = visible.flatMap(event => {
        const candidate = byId.get(event.id);
        return candidate && eventDayKey(candidate) === day ? [candidate] : [];
      });
      replaceDraft(current); rememberEvents(current);
      const budget = BUDGET_OPTIONS.find(option => option.id === budgetId) ?? BUDGET_OPTIONS[0];
      if (budget.maxAmount !== null) {
        const costs = current.map(eventCostCents);
        if (costs.some(cost => cost === null) || costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0) > Math.round(budget.maxAmount * 100)) {
          setAttendError('Event prices changed and this plan exceeds your budget. Remove an event or generate a new plan.');
          return;
        }
      }
      const ids = current.filter(event => !selectionRef.current.includes(event.id) && registrationOpen(event)).map(event => event.id);
      const skipped = visible.filter(event => !byId.has(event.id) || !selectionRef.current.includes(event.id) &&
        (!current.some(item => item.id === event.id) || !registrationOpen(byId.get(event.id)!))).length;
      if (!ids.length) {
        if (!skipped && current.length) onAttended(day);
        else setAttendError('These events are no longer accepting registration. Choose another day or generate a new plan.');
        return;
      }
      const complete = await setBulkRsvp(ids, true);
      if (!alive.current) return;
      await Promise.all([refreshSelections(false, true), refreshEvents()]);
      if (!alive.current) return;
      if (complete && !skipped) onAttended(day);
      else setAttendError(complete
        ? `${ids.length} added. ${skipped} unavailable ${skipped === 1 ? 'event was' : 'events were'} skipped. Your attending list has been updated.`
        : 'Some registrations could not be completed. Successful registrations are retained; retry to add the remaining available events.');
    } catch {
      if (alive.current) {
        setAttendError('Registration could not be completed. Some choices may have saved; check your attending list before retrying.');
        await Promise.all([refreshSelections(false, true), refreshEvents()]);
      }
    } finally {
      operation.current = false;
      if (alive.current) setAttending(false);
    }
  };

  const save = async () => {
    if (operation.current || !savedItinerariesReady || !visible.length) return;
    operation.current = true; setSaving(true); setSaveError(null);
    try {
      const saved = await saveItinerary(name.trim() || `Surprise Me ${formatCalendarDate(day)}`, visible);
      if (alive.current && saved) { setNameOpen(false); Alert.alert('Itinerary saved', 'Your plan is available in Saved Itineraries.'); }
    } catch {
      if (alive.current) setSaveError('This itinerary could not be saved. Please try again.');
    } finally { operation.current = false; if (alive.current) setSaving(false); }
  };

  return <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}>
    <View style={[styles.header, { borderBottomColor: colors.border }]}>
      <AppText accessibilityRole="header" style={styles.title}>Surprise Me!</AppText>
      <Pressable onPress={onBack} disabled={busy} accessibilityRole="button" accessibilityLabel="Cancel Surprise Me plan"
        accessibilityState={{ disabled: busy }} style={styles.iconButton}>
        <Ionicons name="close" size={24} color={colors.text} />
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <AppText color={colors.muted} style={styles.note}>Choose today or a future day. Swipe left to remove an event, or tap it for details.</AppText>
      <AppText style={styles.choiceSummary} color={colors.primary}>
        Budget: {(BUDGET_OPTIONS.find(option => option.id === budgetId) ?? BUDGET_OPTIONS[0]).label}
        {constraints?.respectPreferences && constraints.preferredCategories.length ? ' · Using your preferences' : ' · All categories'}
      </AppText>
      <Calendar current={month} minDate={today} hideExtraDays enableSwipeMonths disableAllTouchEventsForDisabledDays
        disableArrowLeft={busy || month.slice(0, 7) <= today.slice(0, 7)} disableArrowRight={busy}
        onPressArrowLeft={(previous, shown) => {
          const shownMonth = shown?.toString('yyyy-MM') || month.slice(0, 7);
          if (!operation.current && shownMonth > localTodayKey().slice(0, 7)) previous();
        }}
        onPressArrowRight={next => { if (!operation.current) next(); }}
        onMonthChange={(value: { dateString: string }) => setMonth(value.dateString)}
        onDayPress={(value: { dateString: string }) => {
          if (operation.current || value.dateString < localTodayKey()) return;
          if (value.dateString === day) setReroll(value => value + 1);
          else setDay(value.dateString);
        }}
        markedDates={day >= today ? { [day]: { selected: true, selectedColor: colors.primary } } : {}}
        theme={{ calendarBackground: colors.surface, monthTextColor: colors.text, dayTextColor: colors.text,
          textSectionTitleColor: colors.text, textDisabledColor: colors.muted, todayTextColor: colors.primary,
          arrowColor: colors.primary, selectedDayTextColor: colors.onPrimary }} />
      <FieldError message={planError} />
      {!constraints && <View>
        {preferencesLoading && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading your preferences" />}
        <FieldError message={preferencesError} />
        {preferencesError && <AppButton title="Retry preferences" variant="quiet" onPress={() => { void refreshPreferences(); }} />}
      </View>}
      <View style={styles.listHeading}>
        <AppText style={styles.sectionTitle}>{formatCalendarDate(day)}</AppText>
        <AppButton title="Generate again" minHeight={44} variant="quiet" disabled={busy || generating || !constraints}
          onPress={() => setReroll(value => value + 1)} />
      </View>
      {generating && <ActivityIndicator color={colors.primary} accessibilityLabel="Generating your day plan" />}
      {visible.length > 0 && <View style={styles.listHeading}>
        <AppText color={colors.muted} style={styles.note}>{visible.length} events{totalCents === null ? '' : ` · $${(totalCents / 100).toFixed(2)} total`}</AppText>
        <View style={styles.inlineActions}>
          <AppButton title="Save plan" minHeight={44} variant="quiet" disabled={busy || generating || !savedItinerariesReady || savedItinerariesLoading}
            onPress={() => { setName(`Surprise Me ${formatCalendarDate(day)}`); setSaveError(null); setNameOpen(true); }} />
          {mapsUrl && <Pressable accessibilityRole="button" accessibilityLabel="View generated plan in Maps" style={styles.iconButton}
            disabled={busy || generating} onPress={() => { setMapsError(null); void Linking.openURL(mapsUrl).catch(() => setMapsError('Could not open Maps.')); }}>
            <Ionicons name="navigate-outline" size={20} color={colors.primary} />
          </Pressable>}
        </View>
      </View>}
      <FieldError message={mapsError} />
      {visible.map(event => <SwipeToRemoveEvent key={event.id} disabled={busy || generating} accessibilityLabel={`Remove ${event.title} from generated plan`}
        onRemove={() => {
          if (operation.current) return;
          ++version.current; replaceDraft(draftRef.current.filter(item => item.id !== event.id)); setAttendError(null);
        }}>
        <EventCard event={event} horizontal onPress={() => { if (!operation.current) onOpenEvent(event); }} />
        {owned.has(event.id) && <AppText color={colors.primary} style={styles.rowStatus}>Already attending</AppText>}
        {!owned.has(event.id) && !registrationOpen(event, now) && <AppText color={colors.muted} style={styles.rowStatus}>Registration closed</AppText>}
      </SwipeToRemoveEvent>)}
      {!generating && constraints && !planError && !visible.length && <AppText color={colors.muted} style={styles.note}>
        No events remain in this plan. Choose another day or generate again.
      </AppText>}
    </ScrollView>
    {/* This sibling of ScrollView stays on screen; list content cannot cover it. */}
    <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <AppButton title={attending ? 'Attending...' : 'Attend'} onPress={() => { void attend(); }}
        disabled={busy || generating || !selectionsReady || selectionBusy || day < today || (!eligible.length && !allOwned)} />
      <FieldError message={attendError || selectionsError} />
      {!selectionsReady && !selectionsLoading && <AppButton title="Reload attending choices" variant="quiet" minHeight={40}
        onPress={() => { void refreshSelections(); }} disabled={busy} />}
      {!attendError && !selectionsError && <AppText color={colors.muted} style={styles.footerNote}>
        {selectionBusy ? 'Waiting for your event choices to finish saving...' : allOwned ? 'These events are already in your attending list.' : `${eligible.length} new ${eligible.length === 1 ? 'event' : 'events'} to attend. Existing registrations are skipped.`}
      </AppText>}
    </View>
    <SaveItineraryModal visible={nameOpen} value={name} isSaving={saving} colors={colors}
      canSave={savedItinerariesReady} error={saveError || savedItinerariesError} onChangeText={setName}
      onCancel={() => { if (!operation.current) setNameOpen(false); }} onConfirm={() => { void save(); }} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { minHeight: 54, paddingLeft: 16, paddingRight: 8, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1 },
  title: { flex: 1, fontSize: 20, fontWeight: '900' },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 8, paddingBottom: 20 },
  note: { fontSize: 12, lineHeight: 17 },
  choiceSummary: { fontSize: 11, fontWeight: '700' },
  listHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  inlineActions: { flexDirection: 'row', alignItems: 'center' },
  rowStatus: { marginTop: -5, marginBottom: 6, fontSize: 11, fontWeight: '700' },
  footer: { borderTopWidth: 1, paddingTop: 12, paddingHorizontal: 16, gap: 4 },
  footerNote: { fontSize: 11, textAlign: 'center' },
});
