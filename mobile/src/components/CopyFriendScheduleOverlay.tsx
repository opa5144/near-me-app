import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AccessibleModal as Modal } from './AccessibleModal';
import { Ionicons } from '@expo/vector-icons';
import { isAxiosError } from 'axios';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { copyFriendDaySchedule, fetchFriendDaySchedule } from '../api/friends';
import type { CopyFriendDayResult, FriendDaySchedule } from '../api/friends';
import { settingsErrorMessage } from '../api/settings';
import { useEvents } from '../context/EventsContext';
import { useTheme } from '../context/ThemeContext';
import type { EventItem } from '../data/events';
import { isAvailableEvent } from '../utils/eventAvailability';
import { formatEventPrice } from '../utils/eventPrice';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { EventDayPicker } from './EventDayPicker';
import { FieldError } from './FieldError';

type Props = { friendId: string; friendName: string; onClose: () => void };

function registrationOpen(event: EventItem, now: number) {
  const closesAt = Date.parse(event.registrationClosesAt || event.endsAt);
  return isAvailableEvent(event, now) && Number.isFinite(closesAt) && closesAt > now;
}

const skippedLabel: Record<CopyFriendDayResult['skipped'][number]['reason'], string> = {
  already_attending: 'Already attending — skipped',
  unavailable: 'Unavailable — skipped',
  registration_closed: 'Registration closed — skipped',
  no_longer_attending: 'Friend is no longer attending — skipped',
};

// Mounted only while open, so a different friend or a later visit starts with a
// fresh schedule. A full-screen modal also works above the profile's own sheet.
export function CopyFriendScheduleOverlay({ friendId, friendName, onClose }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { attendingEventIds, selectionsReady, selectionsLoading, selectionsError, selectionsSavingEventIds,
    refreshSelections, refreshEvents, rememberEvents } = useEvents();
  const [requestedDate, setRequestedDate] = useState<string | undefined>();
  const [schedule, setSchedule] = useState<FriendDaySchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CopyFriendDayResult | null>(null);
  const [now, setNow] = useState(Date.now());
  const version = useRef(0);
  const busyRef = useRef(false);
  const callbacks = useRef({ refreshSelections, refreshEvents, rememberEvents });
  callbacks.current = { refreshSelections, refreshEvents, rememberEvents };

  useEffect(() => {
    const current = ++version.current;
    const controller = new AbortController();
    setLoading(true); setLoadError(null); setSchedule(null); setCopyError(null); setResult(null);
    void fetchFriendDaySchedule(friendId, requestedDate, controller.signal)
      .then(data => { if (version.current === current && !controller.signal.aborted) setSchedule(data); })
      .catch(reason => {
        if (version.current === current && !controller.signal.aborted) {
          setLoadError(settingsErrorMessage(reason, 'Unable to load your friend’s schedule. Please try again.'));
        }
      })
      .finally(() => { if (version.current === current) setLoading(false); });
    return () => { ++version.current; controller.abort(); };
  }, [friendId, requestedDate, attempt]);

  // Expired registrations become visibly unavailable even while this overlay
  // stays open. Submission always checks the same rules again on the server.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const instant = Date.now();
      setNow(instant);
      const boundaries = (schedule?.events ?? []).flatMap(event => [
        Date.parse(event.endsAt), Date.parse(event.registrationClosesAt || event.endsAt),
      ]).filter(value => value > instant);
      if (boundaries.length) timer = setTimeout(tick, Math.min(60000, Math.max(1, Math.min(...boundaries) - instant + 1)));
    };
    tick();
    return () => { if (timer) clearTimeout(timer); };
  }, [schedule]);

  const added = new Set(result?.addedEventIds ?? []);
  const attending = new Set([...attendingEventIds, ...added]);
  const skipped = new Map(result?.skipped.map(item => [item.eventId, item.reason]) ?? []);
  const eligibleCount = schedule?.events.filter(event => !attending.has(event.id) && registrationOpen(event, Math.max(now, Date.now()))).length ?? 0;
  const selectionBusy = selectionsLoading || selectionsSavingEventIds.length > 0;
  const close = () => { if (!busyRef.current) onClose(); };

  const copy = async () => {
    if (busyRef.current || loading || loadError || !schedule?.date || !selectionsReady || selectionBusy || !eligibleCount) return;
    const current = version.current;
    const day = schedule.date;
    const preview = schedule.events;
    busyRef.current = true; setBusy(true); setCopyError(null); setResult(null);
    try {
      const saved = await copyFriendDaySchedule(friendId, day);
      if (version.current !== current) return;
      setResult(saved);
      const addedIds = new Set(saved.addedEventIds);
      callbacks.current.rememberEvents(preview.filter(event => addedIds.has(event.id)));
      // Read actual saved choices after the mutation; do not copy another
      // person's check-in, interested flag, or ratings into local state.
      await Promise.all([callbacks.current.refreshSelections(), callbacks.current.refreshEvents()]);
    } catch (reason: unknown) {
      if (version.current !== current) return;
      // A multi-event copy can report committed rows even when a later write
      // fails. Keep those results visible and refresh actual saved choices.
      if (isAxiosError<Partial<CopyFriendDayResult>>(reason)) {
        const progress = reason.response?.data;
        if (Array.isArray(progress?.addedEventIds) && progress.addedEventIds.every(id => typeof id === 'string') &&
            Array.isArray(progress.skipped) && progress.skipped.every(item => item && typeof item.eventId === 'string' && item.reason in skippedLabel)) {
          setResult({ addedEventIds: progress.addedEventIds, skipped: progress.skipped });
        }
      }
      setCopyError(settingsErrorMessage(reason, 'Copying was interrupted. Some registrations may have saved; reload your attending list before retrying.'));
      await Promise.all([callbacks.current.refreshSelections(), callbacks.current.refreshEvents()]);
    } finally {
      if (version.current === current) { busyRef.current = false; setBusy(false); }
    }
  };

  return <Modal visible presentationStyle="fullScreen" animationType="slide" onRequestClose={close}
    statusBarTranslucent navigationBarTranslucent>
    <View accessibilityViewIsModal onAccessibilityEscape={close} style={[styles.screen, {
      backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom,
    }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={styles.heading}>
          <AppText accessibilityRole="header" style={styles.title}>Copy Day’s Schedule</AppText>
          <AppText color={colors.muted} style={styles.subtitle}>{friendName}</AppText>
        </View>
        <Pressable onPress={close} disabled={busy} accessibilityRole="button" accessibilityLabel="Close schedule"
          accessibilityState={{ disabled: busy }} style={styles.close}>
          <Ionicons name="close" size={24} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText color={colors.muted} style={styles.note}>
          Choose a day to see the events your friend is attending. Add the available events to your own attending list; existing registrations are skipped.
        </AppText>
        <EventDayPicker label="Schedule date" date={schedule?.date ?? requestedDate ?? ''}
          onDateChange={date => { if (!busyRef.current) setRequestedDate(date); }}
          allowedDates={schedule?.dates ?? []} disabled={busy || loading || !schedule?.dates.length}
          emptyLabel="No scheduled days" error={loadError} />
        {loading && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading friend’s schedule" />}
        {loadError && <AppButton title="Retry schedule" variant="secondary" onPress={() => setAttempt(value => value + 1)} />}
        {!loading && !loadError && schedule && <>
          <AppText style={styles.sectionTitle}>{schedule.events.length} {schedule.events.length === 1 ? 'event' : 'events'} attending</AppText>
          {!schedule.events.length && <AppText color={colors.muted} style={styles.note}>Your friend has no available attending events for this day.</AppText>}
          {schedule.events.map(event => {
            const reason = skipped.get(event.id);
            const status = added.has(event.id) ? 'Added to your attending list'
              : reason ? skippedLabel[reason] : attending.has(event.id) ? 'Already attending — will be skipped'
              : !isAvailableEvent(event, now) ? 'Unavailable — will be skipped'
              : !registrationOpen(event, now) ? 'Registration closed — will be skipped' : 'Ready to add';
            return <View key={event.id} style={[styles.event, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.eventHeading}>
                <AppText style={styles.eventTitle}>{event.title}</AppText>
                <AppText color={colors.primary} style={styles.price}>{formatEventPrice(event)}</AppText>
              </View>
              <AppText color={colors.primary} style={styles.eventInfo}>{event.date} · {event.time}</AppText>
              <AppText color={colors.muted} style={styles.eventInfo}>{event.venue}</AppText>
              <AppText color={attending.has(event.id) ? colors.primary : colors.muted} style={styles.status}>{status}</AppText>
            </View>;
          })}
        </>}
        {result && <View accessibilityLiveRegion="polite" style={[styles.result, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppText style={styles.sectionTitle}>{result.addedEventIds.length} added · {result.skipped.length} skipped</AppText>
          <AppText color={colors.muted} style={styles.note}>Your attending list has been updated.</AppText>
        </View>}
        {!loading && !loadError && Boolean(schedule?.events.length) && <View style={styles.actions}>
          <AppButton title={busy ? 'Adding events...' : `Add ${eligibleCount} ${eligibleCount === 1 ? 'event' : 'events'} to Attending`}
            onPress={() => { void copy(); }} disabled={busy || !selectionsReady || selectionBusy || eligibleCount === 0} />
          <FieldError message={copyError} />
          <FieldError message={selectionsError} />
          {!selectionsReady && !selectionsLoading && <AppButton title="Reload your attending list" variant="quiet"
            onPress={() => { void refreshSelections(); }} disabled={busy} />}
          {selectionBusy && !busy && <AppText color={colors.muted} style={styles.note}>Waiting for your event choices to finish saving...</AppText>}
        </View>}
        <AppButton title={result ? 'Done' : 'Cancel'} variant="secondary" onPress={close} disabled={busy} />
      </ScrollView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, paddingHorizontal: 16, paddingVertical: 10 },
  heading: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800' },
  subtitle: { fontSize: 13, marginTop: 2 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 10, paddingBottom: 28 },
  note: { fontSize: 12, lineHeight: 18 },
  sectionTitle: { fontWeight: '800', fontSize: 14 },
  event: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 4 },
  eventHeading: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  eventTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  price: { fontWeight: '800', fontSize: 13 },
  eventInfo: { fontSize: 12 },
  status: { fontSize: 11, fontWeight: '700', marginTop: 3 },
  result: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 4 },
  actions: { gap: 6 },
});
