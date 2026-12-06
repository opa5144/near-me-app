import { api } from './client';
import { normalizeEvent } from './events';
import type { EventItem } from '../data/events';

type ApiEvent = Parameters<typeof normalizeEvent>[0];

export interface EventPageQuery {
  q?: string;
  categories?: string[];
  hideMine?: boolean;
  maxPrice?: number;
  cursor?: string | null;
  limit?: number;
}

export interface EventPagination {
  limit: number;
  hasNext: boolean;
  hasPrevious: boolean;
  nextCursor: string | null;
  previousCursor: string | null;
}

export interface EventPage {
  events: EventItem[];
  pagination: EventPagination;
}

// Only one requested page is transferred. Cursor tokens contain navigation state,
// not event records, and filters are always applied by the backend first.
export async function fetchEventPage(query: EventPageQuery = {}, signal?: AbortSignal): Promise<EventPage> {
  const { data } = await api.get<{ events: ApiEvent[]; pagination: EventPagination }>('/events/search', {
    signal,
    params: {
      q: query.q?.trim() || undefined,
      categories: query.categories?.length ? query.categories.join(',') : undefined,
      hideMine: query.hideMine ? 'true' : undefined,
      maxPrice: query.maxPrice,
      cursor: query.cursor || undefined,
      limit: query.limit ?? 12,
    },
  });
  return { events: data.events.map(normalizeEvent), pagination: data.pagination };
}

// Private saved choices remain available to Home/Plans without downloading the
// entire public catalog just to find the user's own selected events.
export async function fetchSelectedUpcomingEvents(signal?: AbortSignal): Promise<EventItem[]> {
  const { data } = await api.get<{ events: ApiEvent[] }>('/events/selected/upcoming', { signal });
  return data.events.map(normalizeEvent);
}

export async function fetchEventsByIds(ids: string[], signal?: AbortSignal): Promise<EventItem[]> {
  if (!ids.length) return [];
  const unique = [...new Set(ids)];
  const events: EventItem[] = [];
  // Each lookup is bounded; saved plans can still reference more than one page.
  for (let offset = 0; offset < unique.length; offset += 100) {
    const { data } = await api.get<{ events: ApiEvent[] }>('/events/by-ids', {
      signal, params: { ids: unique.slice(offset, offset + 100).join(',') },
    });
    events.push(...data.events.map(normalizeEvent));
  }
  return events;
}

export interface SurpriseEventFilters {
  categories?: string[];
  maxPrice?: number;
  limit?: number;
  // Calendar key for the event's displayed start day in its venue timezone.
  date?: string;
}

// Keep the existing signal-only call compatible; planner constraints narrow the
// server's candidate pool before it picks a bounded random sample.
export async function fetchSurpriseEvents(signal?: AbortSignal, filters: SurpriseEventFilters = {}): Promise<EventItem[]> {
  const { data } = await api.get<{ events: ApiEvent[] }>('/events/surprise', {
    signal,
    params: {
      categories: filters.categories?.length ? filters.categories.join(',') : undefined,
      maxPrice: filters.maxPrice,
      limit: filters.limit,
      date: filters.date,
    },
  });
  return data.events.map(normalizeEvent);
}
