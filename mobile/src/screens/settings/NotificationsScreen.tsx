import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AccessibleText as Text } from '../../components/AccessibleText';
import { useFocusEffect } from '@react-navigation/native';
import { ScreenHeader } from '../../components/ScreenHeader';
import { AppButton } from '../../components/AppButton';
import { useTheme } from '../../context/ThemeContext';
import { fetchNotificationSettings, settingsErrorMessage } from '../../api/settings';
import type { NotificationsResponse } from '../../api/settings';
import { saveNotificationPreferences } from '../../api/notifications';
import type { ChannelChoices, NotificationType, TypeChannelChoices } from '../../api/notifications';

const EVENT_ALERTS: Array<{ type: NotificationType; title: string; note: string }> = [
  { type: 'EVENT_INVITE', title: 'Event invitation from a friend', note: 'When an accepted friend invites you to an event.' },
  { type: 'REGISTRATION_CONFIRMED', title: 'Registration confirmed', note: 'When you choose Attending.' },
  { type: 'REGISTRATION_CANCELLED', title: 'Registration cancelled', note: 'When you cancel your registration.' },
  { type: 'EVENT_STARTS_24H', title: 'Event starts in 24 hours', note: 'For events you are attending.' },
  { type: 'EVENT_STARTS_1H', title: 'Event starts in 1 hour', note: 'For events you are attending.' },
  { type: 'EVENT_CANCELLED', title: 'Event cancelled', note: 'For events you are interested in or attending.' },
  { type: 'EVENT_DATETIME_CHANGED', title: 'Event date or time changed', note: 'For events you are interested in or attending.' },
  { type: 'EVENT_LOCATION_CHANGED', title: 'Event location changed', note: 'For events you are interested in or attending.' },
  { type: 'SAVED_EVENT_REGISTRATION_CLOSING', title: 'Saved event registration closing', note: '24 hours before the deadline, if you have not registered.' },
  { type: 'FOLLOWED_ORGANIZER_NEW_EVENT', title: 'New event from a user you follow', note: 'When a followed user hosts a new event.' },
  { type: 'RATE_ATTENDED_EVENT', title: 'Rate an attended event', note: 'One hour after it ends, if you have not rated it yet.' },
];
const SOCIAL_ALERTS: Array<{ type: NotificationType; title: string; note: string }> = [
  { type: 'FRIEND_REQUEST', title: 'New friend request', note: 'When another user sends you a friend request.' },
  { type: 'MESSAGE_RECEIVED', title: 'New message', note: 'When another user sends you a direct message.' },
];

function NotificationRow({ title, note, value, disabled, onChange }: { title: string; note?: string; value: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }, disabled && styles.disabled]}>
      <View style={styles.rowCopy}><Text style={[styles.title, { color: colors.text }]}>{title}</Text>{note && <Text style={[styles.rowNote, { color: colors.muted }]}>{note}</Text>}</View>
      <Switch accessibilityLabel={title} accessibilityState={{ checked: value, disabled }}
        value={value} onValueChange={onChange} disabled={disabled} trackColor={{ false: colors.controlBorder, true: colors.primary }} />
    </View>
  );
}

export function NotificationsScreen({ navigation }: any) {
  const { colors } = useTheme();
  const errorColor = colors.error;
  const [model, setModel] = useState<NotificationsResponse | null>(null);
  const [channels, setChannels] = useState<ChannelChoices | null>(null);
  const [typeChannels, setTypeChannels] = useState<TypeChannelChoices>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const viewVersion = useRef(0);
  const pendingSave = useRef<Promise<NotificationsResponse> | null>(null);

  // Opening or explicitly retrying reloads settings. Edits never trigger a GET,
  // and a later visit waits for an earlier save before reading the account again.
  useFocusEffect(useCallback(() => {
    const version = ++viewVersion.current;
    const controller = new AbortController();
    setIsLoading(true); setLoadError(null); setSaveError(null); setSaved(false); setModel(null); setChannels(null); setTypeChannels({});
    async function load() {
      try {
        await pendingSave.current?.catch(() => undefined);
        if (controller.signal.aborted) return;
        const response = await fetchNotificationSettings(controller.signal);
        if (viewVersion.current === version) {
          setModel(response); setChannels(response.channels); setTypeChannels(response.typeChannels);
        }
      } catch (error: unknown) {
        if (viewVersion.current === version && !controller.signal.aborted) setLoadError(settingsErrorMessage(error, 'Unable to load notification preferences. Please try again.'));
      } finally {
        if (viewVersion.current === version) { setIsLoading(false); setIsSaving(false); }
      }
    }
    void load();
    return () => { ++viewVersion.current; controller.abort(); };
  }, [loadAttempt]));

  function editInAppChannel(value: boolean) {
    if (pendingSave.current) return;
    // Turning off the master leaves every individual alert choice intact.
    setChannels(current => current ? { ...current, inApp: value } : current);
    setSaveError(null); setSaved(false);
  }
  function editAlert(type: NotificationType, value: boolean) {
    if (pendingSave.current) return;
    setTypeChannels(current => ({ ...current, [type]: { ...current[type], inApp: value } }));
    setSaveError(null); setSaved(false);
  }
  function renderTypeAlerts(alerts: typeof EVENT_ALERTS) {
    return alerts.map(alert => <NotificationRow key={alert.type} title={alert.title} note={alert.note}
      value={typeChannels[alert.type]?.inApp !== false} disabled={isSaving || channels?.inApp !== true}
      onChange={value => editAlert(alert.type, value)} />);
  }
  async function handleSave() {
    if (!channels || !model || isLoading || isSaving || pendingSave.current) return;
    setIsSaving(true); setSaveError(null); setSaved(false);
    const version = viewVersion.current;
    const contacts = model.contacts;
    // Only edit working in-app choices. Hidden external-channel settings and
    // legacy preference gates stay in the database without being overwritten.
    const inAppChoices: TypeChannelChoices = Object.fromEntries([...EVENT_ALERTS, ...SOCIAL_ALERTS].map(alert => [
      alert.type, { inApp: typeChannels[alert.type]?.inApp !== false },
    ]));
    const request: Promise<NotificationsResponse> = saveNotificationPreferences({ channels: { inApp: channels.inApp }, typeChannels: inAppChoices })
      .then(preferences => ({ ...preferences, contacts }));
    pendingSave.current = request;
    try {
      const response = await request;
      if (viewVersion.current !== version) return;
      setModel(response); setChannels(response.channels); setTypeChannels(response.typeChannels); setSaved(true);
    } catch (error: unknown) {
      if (viewVersion.current === version) setSaveError(settingsErrorMessage(error, 'Unable to save notification preferences. Please try again.'));
    } finally {
      if (pendingSave.current === request) pendingSave.current = null;
      if (viewVersion.current === version) setIsSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { backgroundColor: colors.background }]}>
      <AppButton title="‹ Back to Settings" variant="quiet" alignment="left" onPress={() => navigation.goBack()} disabled={isSaving} style={styles.backButton} />
      <ScreenHeader title="Notification Settings" subtitle="Choose which updates appear in your inbox." />
      {isLoading ? <View style={styles.status}><ActivityIndicator color={colors.primary} /><Text style={[styles.note, { color: colors.muted }]}>Loading notification preferences...</Text></View> : loadError ? (
        <View style={styles.status}><Text accessibilityRole="alert" style={[styles.note, { color: errorColor }]}>{loadError}</Text><AppButton title="Retry" onPress={() => setLoadAttempt(current => current + 1)} /></View>
      ) : model && channels ? (
        <>
          <AppButton title="Open Notification Inbox" variant="quiet" alignment="left" onPress={() => navigation.navigate('NotificationInbox')} disabled={isSaving} />
          <NotificationRow title="In-app notifications" note="Turning this off keeps your existing inbox and individual choices."
            value={channels.inApp} disabled={isSaving} onChange={editInAppChannel} />

          <Text style={[styles.sectionHeader, { color: colors.text }]}>Event Notifications</Text>
          {renderTypeAlerts(EVENT_ALERTS)}
          <Text style={[styles.sectionHeader, { color: colors.text }]}>Friends & Messages</Text>
          {renderTypeAlerts(SOCIAL_ALERTS)}
          {saveError && <Text accessibilityRole="alert" style={[styles.feedback, { color: errorColor }]}>{saveError}</Text>}
          {saved && <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: colors.primary }]}>Your notification preferences have been saved.</Text>}
          {isSaving && <ActivityIndicator color={colors.primary} style={styles.savingIndicator} />}
          <AppButton title={isSaving ? 'Saving...' : 'Save Changes'} onPress={handleSave} disabled={isSaving} style={styles.saveButton} />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, flexGrow: 1 },
  backButton: { marginLeft: -8, paddingHorizontal: 8, marginBottom: 8 },
  sectionHeader: { fontSize: 12, fontWeight: '700', marginTop: 20, marginBottom: 8, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, padding: 12, borderRadius: 10, marginBottom: 8, gap: 12 },
  rowCopy: { flex: 1 },
  title: { fontSize: 12, fontWeight: '600' },
  rowNote: { fontSize: 11, lineHeight: 17, marginTop: 5 },
  note: { fontSize: 12, lineHeight: 19 },
  disabled: { opacity: 0.5 },
  status: { paddingVertical: 32, gap: 16 },
  feedback: { fontSize: 13, lineHeight: 20, marginTop: 12 },
  savingIndicator: { marginVertical: 12 },
  saveButton: { marginTop: 20, marginBottom: 16 },
});
