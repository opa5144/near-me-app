import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { AccessibleTextInput as TextInput } from '../../components/AccessibleTextInput';
import { FieldError } from '../../components/FieldError';
import { fetchMessages, markMessagesRead, sendMessage } from '../../api/messages';
import type { DirectMessage, MessageUser } from '../../api/messages';
import { settingsErrorMessage } from '../../api/settings';
import { useTheme } from '../../context/ThemeContext';
import { useUserData } from '../../context/UserDataContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import { useNotifications } from '../../context/NotificationsContext';
import { useForegroundPolling } from '../../utils/useForegroundPolling';
import { formatEventDate } from '../../utils/dateFormat';

const mergeMessages = (previous: DirectMessage[], incoming: DirectMessage[]) => {
  const saved = new Map(previous.map(message => [message.id, message]));
  incoming.forEach(message => saved.set(message.id, message));
  return [...saved.values()].sort((a, b) => a.id.localeCompare(b.id));
};
const timestamp = (value: string) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? `${formatEventDate(value)} · ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : '';
};
const validationError = (value: string) => !value.trim() ? 'Enter a message.'
  : value.trim().length > 2000 ? 'Use no more than 2,000 characters.'
  : /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value) ? 'Remove unsupported control characters.' : null;

// Keyed by the other participant, so drafts and in-flight reads never leak to a
// different conversation. Polling supplies updates without a third-party API.
export function ConversationScreen({ userId, onBack }: { userId: string; onBack: () => void }) {
  return <Conversation key={userId} userId={userId} onBack={onBack} />;
}

function Conversation({ userId, onBack }: { userId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const { reduceMotion } = useAccessibility();
  const { user } = useUserData();
  const { refresh: refreshNotifications } = useNotifications();
  const insets = useSafeAreaInsets();
  const [recipient, setRecipient] = useState<MessageUser | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [canSend, setCanSend] = useState(false);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const alive = useRef(true);
  const focused = useRef(false);
  const initialized = useRef(false);
  const latestId = useRef<string | undefined>(undefined);
  const nearBottom = useRef(true);
  const scrollAfterLayout = useRef(true);
  const list = useRef<FlatList<DirectMessage>>(null);
  const olderRequest = useRef<AbortController | null>(null);
  const sendingNow = useRef(false);
  const refreshingNow = useRef(false);
  const attempt = useRef<{ text: string; id: string } | null>(null);
  const readThrough = useRef<string | null>(null);
  const visibleIncoming = useRef<string | null>(null);
  const reading = useRef(false);
  const pendingRead = useRef<string | null>(null);
  const readAction = useRef<(id: string) => void>(() => undefined);
  const ownId = user?._id?.toLowerCase();
  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 50 }).current;

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; olderRequest.current?.abort(); };
  }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));

  const acknowledge = useCallback(async (id: string) => {
    if (!focused.current || AppState.currentState !== 'active' || (readThrough.current && id <= readThrough.current)) return;
    if (reading.current) { if (!pendingRead.current || id > pendingRead.current) pendingRead.current = id; return; }
    reading.current = true;
    try {
      await markMessagesRead(userId, id);
      if (!alive.current) return;
      readThrough.current = id; setReadError(null);
      void refreshNotifications();
    } catch (reason: unknown) {
      if (alive.current) setReadError(settingsErrorMessage(reason, 'Messages loaded, but their read status could not be saved.'));
    } finally {
      reading.current = false;
      const next = pendingRead.current; pendingRead.current = null;
      if (next && alive.current && next !== readThrough.current) readAction.current(next);
    }
  }, [userId, refreshNotifications]);
  readAction.current = id => { void acknowledge(id); };
  const viewabilityChanged = useRef(({ viewableItems }: { viewableItems: { item: DirectMessage; isViewable: boolean }[] }) => {
    const visible = viewableItems.filter(item => item.isViewable && item.item.from.toLowerCase() === userId.toLowerCase()).map(item => item.item.id).sort();
    if (visible.length) {
      visibleIncoming.current = visible[visible.length - 1];
      readAction.current(visibleIncoming.current);
    }
  }).current;

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (refreshingNow.current) return;
    refreshingNow.current = true;
    try {
      const after = initialized.current ? latestId.current : undefined;
      const saved = await fetchMessages(userId, { ...(after ? { after } : {}), signal });
      if (!alive.current || signal?.aborted) return;
      setRecipient(saved.recipient); setCanSend(saved.canSend); setLoadError(null);
      if (!after) {
        setOlderCursor(saved.hasMore ? saved.nextCursor : null);
        initialized.current = true;
      }
      if (saved.messages.length) {
        latestId.current = saved.messages[saved.messages.length - 1].id;
        if (nearBottom.current) scrollAfterLayout.current = true;
        setMessages(previous => mergeMessages(previous, saved.messages));
      }
      // An after-page can have a backlog; the next foreground interval resumes
      // from its last returned ID instead of silently skipping unseen messages.
    } catch (reason: unknown) {
      if (alive.current && !signal?.aborted) setLoadError(settingsErrorMessage(reason, 'Unable to load this conversation. Please try again.'));
    } finally { refreshingNow.current = false; if (alive.current && !signal?.aborted) setLoading(false); }
  }, [userId]);
  useForegroundPolling(refresh);

  const loadOlder = async () => {
    if (!olderCursor || olderRequest.current) return;
    const controller = new AbortController(); olderRequest.current = controller;
    setLoadingOlder(true); setOlderError(null);
    try {
      const saved = await fetchMessages(userId, { before: olderCursor, signal: controller.signal });
      if (!alive.current || controller.signal.aborted) return;
      setMessages(previous => mergeMessages(previous, saved.messages));
      setOlderCursor(saved.hasMore ? saved.nextCursor : null);
    } catch (reason: unknown) {
      if (alive.current && !controller.signal.aborted) setOlderError(settingsErrorMessage(reason, 'Unable to load older messages.'));
    } finally {
      if (olderRequest.current === controller) olderRequest.current = null;
      if (alive.current && !controller.signal.aborted) setLoadingOlder(false);
    }
  };

  const send = async () => {
    const invalid = validationError(draft);
    setFieldError(invalid);
    if (invalid || !canSend || sendingNow.current || !ownId) return;
    const text = draft.trim();
    if (!attempt.current || attempt.current.text !== text) {
      attempt.current = { text, id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}` };
    }
    sendingNow.current = true; setSending(true); setSendError(null); setStatus('');
    try {
      const saved = await sendMessage(userId, text, attempt.current.id);
      if (!alive.current) return;
      // Preserve the receive cursor: a send response can be newer than a still
      // unseen incoming message. Incremental reads must not jump past that gap.
      setMessages(previous => mergeMessages(previous, [saved]));
      scrollAfterLayout.current = true;
      setDraft(''); setFieldError(null); attempt.current = null; setStatus('Message sent.');
    } catch (reason: unknown) {
      if (alive.current) setSendError(settingsErrorMessage(reason, 'Unable to send this message. Tap Send to retry.'));
    } finally { sendingNow.current = false; if (alive.current) setSending(false); }
  };

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    style={[styles.fill, { backgroundColor: colors.background, paddingBottom: insets.bottom }]}>
    <View style={[styles.header, { borderColor: colors.border }]}>
      <AppButton title="Back" variant="quiet" onPress={onBack} />
      <View style={styles.headerCopy}><AppText accessibilityRole="header" style={styles.heading}>{recipient?.name || recipient?.username || 'Conversation'}</AppText>
        {Boolean(recipient?.username) && <AppText color={colors.muted} style={styles.handle}>@{recipient?.username}</AppText>}</View>
    </View>
    {loading ? <ActivityIndicator color={colors.primary} style={styles.loading} accessibilityLabel="Loading conversation" /> : <>
      <View style={styles.notices}><FieldError message={loadError} />
        {loadError && <AppButton title="Retry conversation" variant="quiet" onPress={() => { void refresh(); }} />}</View>
      <FlatList ref={list} data={messages} keyExtractor={item => item.id} style={styles.fill}
        contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onScroll={event => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          nearBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
        }} scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (!scrollAfterLayout.current) return;
          scrollAfterLayout.current = false;
          list.current?.scrollToEnd({ animated: !reduceMotion });
        }}
        onViewableItemsChanged={viewabilityChanged} viewabilityConfig={viewabilityConfig}
        ListHeaderComponent={<><FieldError message={olderError} />{olderCursor && <AppButton
          title={loadingOlder ? 'Loading...' : 'Load older messages'} variant="quiet" disabled={loadingOlder} onPress={() => { void loadOlder(); }} />}</>}
        ListEmptyComponent={!loadError ? <AppText color={colors.muted} style={styles.empty}>No messages yet. Start the conversation below.</AppText> : undefined}
        renderItem={({ item }) => {
          const sentByMe = item.from.toLowerCase() === ownId;
          return <View style={[styles.bubble, sentByMe ? styles.sent : styles.received,
            { backgroundColor: sentByMe ? colors.primaryLight : colors.surface, borderColor: colors.border }]}>
            <AppText style={styles.sender} color={sentByMe ? colors.primary : colors.muted}>{sentByMe ? 'You' : recipient?.name || 'Member'}</AppText>
            <AppText style={styles.message}>{item.message}</AppText>
            <AppText color={colors.muted} style={styles.time}>{timestamp(item.createdAt)}{sentByMe ? ' · Sent' : ''}</AppText>
          </View>;
        }} />
      <ScrollView style={[styles.composerViewport, { backgroundColor: colors.surface, borderColor: colors.border }]}
        contentContainerStyle={styles.composer} keyboardShouldPersistTaps="handled">
        <FieldError message={readError} />
        {readError && <AppButton title="Retry read status" variant="quiet" onPress={() => { if (visibleIncoming.current) readAction.current(visibleIncoming.current); }} />}
        {recipient && !canSend && <AppText color={colors.muted}>This account is unavailable. Your existing conversation remains read-only.</AppText>}
        {canSend && <>
          <View style={styles.labelRow}><AppText nativeID="message-label" style={styles.label}>Message</AppText><AppText color={colors.muted} style={styles.counter}>{draft.length}/2,000</AppText></View>
          <TextInput value={draft} onChangeText={setDraft} onBlur={() => setFieldError(validationError(draft))}
            editable={!sending} multiline maxLength={2000} placeholder="Write a message" placeholderTextColor={colors.muted}
            accessibilityLabel="Message" accessibilityLabelledBy="message-label" accessibilityHint={fieldError ? `Error: ${fieldError}` : 'Up to 2,000 characters.'}
            textAlignVertical="top" style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: fieldError ? colors.error : colors.controlBorder }]} />
          <FieldError message={fieldError} />
          <FieldError message={sendError} />
          <AppText color={colors.muted} accessibilityLiveRegion="polite" style={styles.status}>{status}</AppText>
          <AppButton title={sending ? 'Sending...' : 'Send'} busy={sending} disabled={!ownId} onPress={() => { void send(); }} />
        </>}
      </ScrollView>
    </>}
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, gap: 8, borderBottomWidth: 1 },
  headerCopy: { flex: 1, paddingRight: 12 }, heading: { fontSize: 19, fontWeight: '800' }, handle: { fontSize: 12 },
  loading: { paddingVertical: 40 }, notices: { paddingHorizontal: 16 }, messages: { padding: 16, gap: 10, flexGrow: 1 },
  bubble: { maxWidth: '90%', borderWidth: 1, borderRadius: 14, padding: 12, gap: 5 }, sent: { alignSelf: 'flex-end' }, received: { alignSelf: 'flex-start' },
  sender: { fontSize: 11, fontWeight: '700' }, message: { fontSize: 15, lineHeight: 22 }, time: { fontSize: 10 }, empty: { paddingVertical: 24, lineHeight: 21 },
  composerViewport: { maxHeight: '60%', flexGrow: 0, flexShrink: 1, borderTopWidth: 1 },
  composer: { paddingHorizontal: 16, paddingVertical: 10, gap: 6 }, labelRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  label: { fontSize: 13, fontWeight: '700' }, counter: { fontSize: 11 }, input: { minHeight: 48, maxHeight: 140, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15 },
  status: { fontSize: 11 },
});
