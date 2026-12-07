import { fetchSurpriseEvents } from '../api/eventDiscovery';
import type { EventItem } from '../data/events';
import { formatCalendarDate, parseDisplayDate } from './dateFormat';
import { isAvailableEvent } from './eventAvailability';
import { eventDayKey, localTodayKey } from './eventDay';
import { eventPriceAmount } from './eventPrice';
import { generateSurprisePlan } from './routeFeasibility';
import type { FeasibilityPolicy, PlanFeasibilityOutcome } from './routeFeasibility';

export type BudgetId = 'any' | 'free' | '25' | '50' | '100';

export const BUDGET_OPTIONS: { id: BudgetId; label: string; maxAmount: number | null }[] = [
  { id: 'any', label: 'Any', maxAmount: null },
  { id: 'free', label: 'Free', maxAmount: 0 },
  { id: '25', label: '$25', maxAmount: 25 },
  { id: '50', label: '$50', maxAmount: 50 },
  { id: '100', label: '$100', maxAmount: 100 },
];

export const FEASIBILITY_POLICY: FeasibilityPolicy = {
  travelMode: 'DRIVE', bufferSeconds: 600, maxLegDurationSeconds: 3600, maxApiCallsPerRun: 2,
};

export interface PlanConstraints {
  budgetId: string;
  respectPreferences: boolean;
  preferredCategories: string[];
}

// Unknown legacy prices stay unknown, rather than counting as free. Canonical
// numeric prices and integer cents keep the existing total-budget behavior.
export function eventCostCents(event: EventItem): number | null {
  const canonical = eventPriceAmount(event);
  const label = event.price?.trim() || '';
  const fallback = /^free$/i.test(label) ? 0
    : /^\$?\d[\d,]*(?:\.\d{1,2})?$/.test(label) ? Number(label.replace(/[$,]/g, '')) : null;
  const amount = canonical ?? fallback;
  if (amount === null || !Number.isFinite(amount) || amount < 0) return null;
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function planSignature(events: EventItem[]): string {
  return JSON.stringify(events.map(event => [event.id, event.startsAt, event.endsAt,
    event.latitude, event.longitude, event.venue, event.address]));
}

function matchesPreferredCategory(event: EventItem, preferredCategories: string[]): boolean {
  const preferred = preferredCategories.map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!preferred.length) return true;
  const legacy = event as EventItem & { category?: string; tags?: string[] };
  const categories = [...(event.categories ?? []), ...(legacy.category ? [legacy.category] : []), ...(legacy.tags ?? [])]
    .map(value => String(value).trim().toLowerCase()).filter(Boolean);
  return categories.some(category => preferred.some(value => category === value || category.includes(value) || value.includes(category)));
}

export function applyPlanConstraints(pool: EventItem[], options: PlanConstraints): EventItem[] {
  const budget = BUDGET_OPTIONS.find(value => value.id === options.budgetId) ?? BUDGET_OPTIONS[0];
  const unique = new Map(pool.filter(event => isAvailableEvent(event)).map(event => [event.id, event]));
  let candidates = [...unique.values()].sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt));
  if (options.respectPreferences) candidates = candidates.filter(event => matchesPreferredCategory(event, options.preferredCategories));
  if (budget.maxAmount === null) return candidates;
  let remaining = Math.round(budget.maxAmount * 100);
  return candidates.filter(event => {
    const cents = eventCostCents(event);
    if (cents === null || cents > remaining) return false;
    remaining -= cents;
    return true;
  });
}

function checkCancelled(signal?: AbortSignal) {
  if (!signal?.aborted) return;
  const error = new Error('Planning was cancelled.');
  error.name = 'AbortError';
  throw error;
}

function canPlanOnDay(event: EventItem, day: string): boolean {
  const closing = Date.parse(event.registrationClosesAt || event.endsAt);
  return day >= localTodayKey() && eventDayKey(event) === day && isAvailableEvent(event) &&
    Number.isFinite(closing) && closing > Date.now();
}

// This workflow owns candidate selection and planning only. Registration stays
// in the shared selection writer when the user later presses Attend.
export async function buildSurpriseDayPlan(day: string, options: PlanConstraints, signal?: AbortSignal): Promise<PlanFeasibilityOutcome> {
  checkCancelled(signal);
  if (parseDisplayDate(formatCalendarDate(day)) !== day || day < localTodayKey()) {
    throw new Error('Choose today or a future calendar date.');
  }
  const budget = BUDGET_OPTIONS.find(value => value.id === options.budgetId) ?? BUDGET_OPTIONS[0];
  const sampled = await fetchSurpriseEvents(signal, {
    date: day, categories: options.respectPreferences ? options.preferredCategories : [],
    maxPrice: budget.maxAmount ?? undefined, limit: 15,
  });
  checkCancelled(signal);
  const candidates = applyPlanConstraints(sampled.filter(event => canPlanOnDay(event, day)), options);
  if (!candidates.length) return { events: [], legs: [], allFeasible: true, currentLocation: null, apiCallsUsed: 0 };
  const outcome = await generateSurprisePlan(candidates, process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
    FEASIBILITY_POLICY, 4, null, signal);
  checkCancelled(signal);
  // A candidate can close during the optional route lookup. Do not offer it as
  // a fresh registration afterward; the backend still checks again on Attend.
  const events = outcome.events.filter(event => canPlanOnDay(event, day));
  return events.length === outcome.events.length ? outcome : {
    ...outcome, events, legs: [], allFeasible: events.length < 2,
  };
}
