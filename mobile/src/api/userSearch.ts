import { api } from './client';

export interface UserSearchResult {
  id: string;
  name: string;
  username: string;
  avatar?: string;
  bio?: string;
}
export interface UserSearchPage { users: UserSearchResult[]; nextCursor: string | null }

// Public summaries only. Authentication excludes the current user and the
// server filters unavailable accounts before applying its stable page cursor.
export async function searchUsers(query: string, cursor?: string, signal?: AbortSignal): Promise<UserSearchPage> {
  const { data } = await api.get<UserSearchPage>('/users/search', {
    params: { q: query, limit: 20, ...(cursor ? { cursor } : {}) }, signal,
  });
  return data;
}
