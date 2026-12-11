import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { AccessibleTextInput as TextInput } from './AccessibleTextInput';
import { FieldError } from './FieldError';
import { searchUsers } from '../api/userSearch';
import type { UserSearchResult } from '../api/userSearch';
import { settingsErrorMessage } from '../api/settings';
import { useTheme } from '../context/ThemeContext';

const normalizedQuery = (query: string) => query.trim().replace(/\s+/g, ' ');
const queryLength = (query: string) => query.replace(/^@/, '').length;
const validationMessage = (query: string) => queryLength(query) > 0 && queryLength(query) < 2
  ? 'Enter at least 2 characters.' : query.length > 80 ? 'Use no more than 80 characters.' : null;

export function UserSearchPanel({ active, query, onChangeQuery, onOpenUser }: {
  active: boolean;
  query: string;
  onChangeQuery: (value: string) => void;
  onOpenUser: (user: UserSearchResult) => void;
}) {
  const { colors } = useTheme();
  const q = normalizedQuery(query);
  const ready = queryLength(q) >= 2 && q.length <= 80;
  const [users, setUsers] = useState<UserSearchResult[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const initialRequest = useRef<AbortController | null>(null);
  const moreRequest = useRef<AbortController | null>(null);
  const loadedQuery = useRef('');
  const currentQuery = useRef(q);
  const currentActive = useRef(active);
  currentQuery.current = q;
  currentActive.current = active;

  useEffect(() => {
    const version = ++generation.current;
    initialRequest.current?.abort(); moreRequest.current?.abort();
    initialRequest.current = null; moreRequest.current = null;
    setLoadingMore(false);
    if (!active) { setLoading(false); return; }
    setUsers([]); setCursor(null); loadedQuery.current = ''; setError(null); setPageError(null);
    if (!ready) { setLoading(false); return; }
    const controller = new AbortController(); initialRequest.current = controller;
    setLoading(true);
    const timer = setTimeout(() => {
      void searchUsers(q, undefined, controller.signal).then(saved => {
        if (controller.signal.aborted || version !== generation.current || currentQuery.current !== q || !currentActive.current) return;
        loadedQuery.current = q; setUsers(saved.users); setCursor(saved.nextCursor);
      }).catch((reason: unknown) => {
        if (!controller.signal.aborted && version === generation.current && currentQuery.current === q && currentActive.current) setError(settingsErrorMessage(reason, 'Unable to search people. Please try again.'));
      }).finally(() => {
        if (!controller.signal.aborted && version === generation.current && currentQuery.current === q && currentActive.current) setLoading(false);
        if (initialRequest.current === controller) initialRequest.current = null;
      });
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); moreRequest.current?.abort(); ++generation.current; };
  }, [active, q, ready, attempt]);

  const loadMore = async () => {
    if (!active || !cursor || loading || moreRequest.current || loadedQuery.current !== currentQuery.current) return;
    const version = generation.current;
    const controller = new AbortController(); moreRequest.current = controller;
    setLoadingMore(true); setPageError(null);
    try {
      const saved = await searchUsers(q, cursor, controller.signal);
      if (controller.signal.aborted || version !== generation.current || loadedQuery.current !== currentQuery.current || !currentActive.current) return;
      setUsers(previous => [...new Map([...previous, ...saved.users].map(person => [person.id, person])).values()]);
      setCursor(saved.nextCursor);
    } catch (reason: unknown) {
      if (!controller.signal.aborted && version === generation.current && currentQuery.current === q && currentActive.current) setPageError(settingsErrorMessage(reason, 'Unable to load more people. Please try again.'));
    } finally {
      if (moreRequest.current === controller) moreRequest.current = null;
      if (!controller.signal.aborted && version === generation.current && currentQuery.current === q && currentActive.current) setLoadingMore(false);
    }
  };

  return <View style={styles.fill}>
    <AppText nativeID="user-search-label" style={styles.label}>Search by name or username</AppText>
    <TextInput value={query} onChangeText={onChangeQuery} maxLength={80} autoCorrect={false} autoCapitalize="none"
      accessibilityLabel="Search by name or username" accessibilityLabelledBy="user-search-label"
      accessibilityHint={fieldError ? `Error: ${fieldError}` : 'Enter at least 2 characters to find people.'}
      onBlur={() => setFieldError(validationMessage(q))} returnKeyType="search"
      onSubmitEditing={() => { setFieldError(validationMessage(q)); if (ready) setAttempt(value => value + 1); }}
      placeholder="Name or @username" placeholderTextColor={colors.muted}
      style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: fieldError ? colors.error : colors.controlBorder }]} />
    <FieldError message={fieldError} />
    <FieldError message={error} />
    {error && <AppButton title="Retry user search" variant="quiet" onPress={() => setAttempt(value => value + 1)} />}
    {!ready ? <AppText color={colors.muted} style={styles.empty}>Enter at least 2 characters to find people and open their profile to add them as a friend.</AppText>
      : loading || (loadedQuery.current !== q && !error) ? <ActivityIndicator color={colors.primary} style={styles.loading} accessibilityLabel="Searching people" />
      : <FlatList data={loadedQuery.current === q ? users : []} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}
        ListEmptyComponent={!error ? <AppText color={colors.muted} style={styles.empty}>No people match this search.</AppText> : undefined}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, @${item.username}`}
          accessibilityHint="Opens this user's profile, where you can send a friend request."
          onPress={() => { if (currentActive.current && loadedQuery.current === currentQuery.current) onOpenUser(item); }} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          {item.avatar ? <Image source={{ uri: item.avatar }} accessible={false} style={styles.avatar} />
            : <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: colors.primaryLight }]}><Ionicons name="person-outline" size={22} color={colors.primary} accessible={false} /></View>}
          <View style={styles.copy}><AppText style={styles.name}>{item.name || item.username}</AppText><AppText color={colors.muted} style={styles.handle}>@{item.username}</AppText></View>
          <Ionicons name="chevron-forward" size={19} color={colors.muted} accessible={false} />
        </Pressable>}
        ListFooterComponent={<><FieldError message={pageError} />
          {cursor && loadedQuery.current === q && <AppButton title={loadingMore ? 'Loading...' : pageError ? 'Retry more people' : 'Load more people'} variant="quiet"
            disabled={loadingMore} onPress={() => { void loadMore(); }} />}</>} />}
  </View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 }, label: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 12, minHeight: 48, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15 },
  loading: { paddingVertical: 24 }, empty: { paddingVertical: 20, lineHeight: 21 }, list: { paddingTop: 12, paddingBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 64, padding: 12, borderWidth: 1, borderRadius: 12, gap: 10, marginBottom: 8 },
  avatar: { width: 40, height: 40, borderRadius: 20 }, avatarFallback: { alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1 },
  name: { fontSize: 14, fontWeight: '700' }, handle: { fontSize: 12, marginTop: 3 },
});
