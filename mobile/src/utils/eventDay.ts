import type { EventItem } from '../data/events';
import { formatEventDate, parseDisplayDate } from './dateFormat';

// A day means the event's start date at its venue, matching the backend calendar
// filter. UTC slices would put late-night events on the wrong calendar day.
export function eventDayKey(event: EventItem): string {
  return parseDisplayDate(formatEventDate(event.startsAt, event.timeZone || 'UTC')) || '';
}

export function localTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
