import { api } from './client';

export interface MessageUser { id: string; name: string; username: string; avatar?: string }
export interface DirectMessage {
  id: string;
  from: string;
  to: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}
export interface ConversationSummary {
  user: MessageUser;
  lastMessage: DirectMessage;
  unreadCount: number;
}
export interface ConversationsPage { conversations: ConversationSummary[]; nextCursor: string | null }
export interface MessagePage {
  messages: DirectMessage[];
  hasMore: boolean;
  nextCursor: string | null;
  recipient: MessageUser;
  canSend: boolean;
}

// The API takes only the other participant's ID; the authenticated session owns
// the sender identity. Cursors stay opaque to the UI.
export async function fetchConversations(cursor?: string, signal?: AbortSignal): Promise<ConversationsPage> {
  const { data } = await api.get<ConversationsPage>('/messages', { params: { limit: 30, ...(cursor ? { cursor } : {}) }, signal });
  return data;
}
export async function fetchMessages(userId: string, options: { before?: string; after?: string; signal?: AbortSignal } = {}): Promise<MessagePage> {
  const { signal, ...cursors } = options;
  const { data } = await api.get<MessagePage>('/messages/' + encodeURIComponent(userId), { params: { limit: 30, ...cursors }, signal });
  return data;
}
export async function sendMessage(userId: string, message: string, clientMessageId: string): Promise<DirectMessage> {
  const { data } = await api.post<{ message: DirectMessage }>('/messages/' + encodeURIComponent(userId), { message, clientMessageId });
  return data.message;
}
export async function markMessagesRead(userId: string, throughMessageId: string): Promise<void> {
  await api.patch('/messages/' + encodeURIComponent(userId) + '/read', { throughMessageId });
}
