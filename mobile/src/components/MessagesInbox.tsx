import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { AccessibleTextInput as TextInput } from './AccessibleTextInput';
import { FieldError } from './FieldError';
import { fetchConversations } from '../api/messages';
import type { ConversationSummary, MessageUser } from '../api/messages';
import { settingsErrorMessage } from '../api/settings';
import { useUserData } from '../context/UserDataContext';
import { useTheme } from '../context/ThemeContext';
import { useForegroundPolling } from '../utils/useForegroundPolling';
import { formatEventDate } from '../utils/dateFormat';

export function MessagesInbox({ onOpenConversation, active = true }: { onOpenConversation: (userId: string) => void; active?: boolean }) {
  const { colors } = useTheme();
  const { friends, friendsLoading, friendsError, refreshFriends } = useUserData();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosingFriend, setChoosingFriend] = useState(false);
  const [query, setQuery] = useState('');
  const alive = useRef(true);
  const generation = useRef(0);
  const pending = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; ++generation.current; }; }, []);

  const expanded = useRef(false);
  const load = useCallback(async (signal?: AbortSignal, more?: string, polling = false) => {
    if (pending.current) return;
    pending.current = true;
    const version = generation.current;
    if (more) setLoadingMore(true);
    try {
      const saved = await fetchConversations(more, signal);
      if (!alive.current || signal?.aborted || generation.current !== version) return;
      setConversations(previous => {
        const merged = new Map((more || polling ? previous : []).map(item => [item.user.id, item]));
        saved.conversations.forEach(item => merged.set(item.user.id, item));
        return [...merged.values()].sort((a, b) => b.lastMessage.id.localeCompare(a.lastMessage.id));
      });
      if (!polling || !expanded.current) setCursor(saved.nextCursor);
      setError(null);
    } catch (reason: unknown) {
      if (alive.current && !signal?.aborted) setError(settingsErrorMessage(reason, 'Unable to load messages. Please try again.'));
    } finally {
      pending.current = false;
      if (alive.current && !signal?.aborted) { setLoading(false); setRefreshing(false); setLoadingMore(false); }
    }
  }, []);
  // New conversations still appear while browsing older pages; polling does
  // not replace the user's pagination cursor or discard their loaded history.
  useForegroundPolling(signal => load(signal, undefined, true), active && !choosingFriend);
  const refresh = () => { expanded.current = false; setRefreshing(true); void load(); };
  const pickFriend = () => { setChoosingFriend(true); void refreshFriends(true); };
  const filteredFriends = friends.filter(friend => `${friend.name} ${friend.username}`.toLowerCase().includes(query.trim().toLowerCase()));
  const identity = (person: MessageUser) => <View style={styles.identity}>
    {person.avatar ? <Image source={{ uri: person.avatar }} accessible={false} style={styles.avatar} />
      : <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: colors.primaryLight }]}><Ionicons name="person-outline" size={23} color={colors.primary} accessible={false} /></View>}
    <View style={styles.personCopy}><AppText style={styles.name}>{person.name || person.username || 'Member'}</AppText>
      {Boolean(person.username) && <AppText color={colors.muted} style={styles.handle}>@{person.username}</AppText>}</View>
  </View>;

  return <View style={styles.fill}>
    <View style={styles.toolbar}>
      <AppText accessibilityRole="header" style={styles.heading}>{choosingFriend ? 'Choose a friend' : 'Messages'}</AppText>
      <AppButton title={choosingFriend ? 'Back to messages' : 'New message'} variant="quiet" onPress={choosingFriend ? () => setChoosingFriend(false) : pickFriend} />
    </View>
    {choosingFriend ? <>
      <TextInput accessibilityLabel="Find a friend to message" placeholder="Search friends" placeholderTextColor={colors.muted}
        value={query} onChangeText={setQuery} autoCorrect={false}
        style={[styles.search, { color: colors.text, borderColor: colors.controlBorder, backgroundColor: colors.surface }]} />
      <FieldError message={friendsError} />
      {friendsError && <AppButton title="Retry friends" variant="quiet" onPress={() => void refreshFriends(true)} />}
      {friendsLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : <FlatList data={filteredFriends} keyExtractor={item => item.id}
        ListEmptyComponent={<AppText color={colors.muted} style={styles.empty}>{query.trim() ? 'No friends match this search.' : 'Add a friend or open a user profile to start a conversation.'}</AppText>}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`Message ${item.name}, @${item.username}`}
          onPress={() => onOpenConversation(item.id)} style={[styles.row, { borderColor: colors.border }]}>{identity(item)}</Pressable>} />}
    </> : loading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : <FlatList
      data={conversations} keyExtractor={item => item.user.id} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
      ListEmptyComponent={!error ? <AppText color={colors.muted} style={styles.empty}>No messages yet. Choose New message to start a conversation.</AppText> : undefined}
      renderItem={({ item }) => <Pressable accessibilityRole="button"
        accessibilityLabel={`${item.user.name || item.user.username}. ${item.unreadCount} unread messages. ${item.lastMessage.message}`}
        accessibilityHint="Opens your private conversation."
        onPress={() => onOpenConversation(item.user.id)} style={[styles.row, { borderColor: colors.border }]}>
        {identity(item.user)}
        <View style={styles.previewRow}><AppText numberOfLines={2} color={colors.muted} style={styles.preview}>{item.lastMessage.message}</AppText>
          {item.unreadCount > 0 && <View style={[styles.unread, { backgroundColor: colors.primary }]}><AppText color={colors.onPrimary} style={styles.unreadText}>{item.unreadCount > 99 ? '99+' : item.unreadCount}</AppText></View>}</View>
        <AppText color={colors.muted} style={styles.time}>{formatEventDate(item.lastMessage.createdAt)}</AppText>
      </Pressable>}
      ListFooterComponent={<><FieldError message={error} />
        {error && <AppButton title="Retry messages" variant="quiet" onPress={refresh} />}
        {cursor && <AppButton title={loadingMore ? 'Loading...' : 'Load more conversations'} variant="quiet" disabled={loadingMore || refreshing}
          onPress={() => { expanded.current = true; void load(undefined, cursor); }} />}</>} />}
  </View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontSize: 17, fontWeight: '800' }, list: { paddingBottom: 20 }, loading: { paddingVertical: 24 },
  empty: { paddingVertical: 24, lineHeight: 21 }, row: { borderBottomWidth: 1, paddingVertical: 12, minHeight: 72, gap: 5 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10 }, personCopy: { flex: 1 },
  avatar: { width: 42, height: 42, borderRadius: 21 }, avatarFallback: { justifyContent: 'center', alignItems: 'center' },
  name: { fontSize: 14, fontWeight: '700' }, handle: { fontSize: 12 }, previewRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  preview: { flex: 1, fontSize: 13, lineHeight: 19 }, unread: { minWidth: 24, minHeight: 24, paddingHorizontal: 5, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  unreadText: { fontSize: 11, fontWeight: '700' }, time: { fontSize: 11 },
  search: { borderWidth: 1, borderRadius: 12, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginVertical: 8 },
});
