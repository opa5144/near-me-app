# Discovery, preferences, and event reuse

Implemented December 4, 2026. Existing features and the full Smart Itinerary
Assistant are retained. No existing database records were migrated or rewritten.

## Behavior

- **Home:** selectable category boxes and All initialize from saved category
  preferences. Choices temporarily filter Top Picks; they do not save preferences
  or hide Your Next Event, Most Popular, or notifications. Actual settings changes
  update the defaults. Recommended events come from a bounded backend query.
- **Search:** 12 events per requested page, with Next and Previous. Text,
  categories, Hide my events, and maximum ticket price apply before pagination.
  Changing filters resets the page. Only the current event page is retained;
  stale requests are cancelled and ignored. Existing All/Events/Stores modes,
  store results, and Mine labels remain. Stores retain their existing behavior.
- **Budget:** blank means unlimited; zero means free events. The field validates
  and applies its value on exit, with error text below the input. The backend
  also validates the amount and compares numeric prices rather than labels.
- **Reuse:** archived/cancelled events and private drafts have Reuse as New Draft.
  It creates a new private draft and opens the existing draft editor. Known event
  details and photos copy to new IDs; the schedule and closing deadline are
  cleared. The original, registrations, check-ins, tickets, ratings, invitations,
  and notifications remain unchanged. Existing Edit Draft/Publish and completed
  event rescheduling stay available.
- **First login:** new signup transactions create required setup state in
  UserPreferences. Users choose event categories and cities or Skip. Completion
  is stored per account, so another device does not repeat completed setup.
  Existing accounts are not forced through setup. Settings remain editable later.

Cities continue to use the existing verified city Place IDs and subscribed flags.
This change captures city preferences; it does not equate an event venue's Place
ID with a city ID or introduce a new city-based event-matching algorithm.

## Loading and feature preservation

Search no longer depends on the provider's former full-public-catalog download.
The provider separately loads a 12-event discovery pool, the user's upcoming
interested/attending events, and current details for locally saved itinerary IDs.
Saved event lookup requests are bounded to 100 IDs each. This keeps Next Event,
profile selections, and saved plans intact beyond the first discovery page.

Surprise Me asks the backend for five random available events across the catalog;
it is not restricted to the first 12 discovery results. Its generated records are
cached briefly and refreshed by ID. The assistant's heading, description, and
controls remain. Completed events disappear at their end, and existing QR,
check-in, rating, invitation, and notification rules still apply.

Results are live: events can end or change between page requests. Cursor positions
use creation time and ID, include a filter/account fingerprint, and support
backward navigation without fetching all preceding pages. A page may contain
fewer than 12 events after expiration. No matching event catalog is loaded into
mobile memory merely to calculate page buttons.

## Backend flow and endpoints

Routes attach authentication. Controllers handle HTTP/cache headers and errors.
Services own queries, validation, authorization, and transactions; they receive
plain values, never Express request/response objects. Models own persistence.

| Endpoint | Purpose |
| --- | --- |
| GET /api/events/search | Filtered cursor page; default 12, accepted page size 10–15. |
| GET /api/events/selected/upcoming | Authenticated user's available interested/attending events. |
| GET /api/events/by-ids | Up to 100 public available event IDs per request. |
| GET /api/events/surprise | Five random public available events. |
| POST /api/events/:id/reuse | Owner-only private draft copy; empty request body. |
| POST /api/settings/preferences/onboarding | Atomically save choices or Skip and complete setup. |

The original event-list endpoint remains compatible with older callers. New
mobile discovery uses the bounded endpoints. Draft reuse does not announce an
event; existing publication logic announces it when the new draft is published.

## Created files

| File | Responsibility |
| --- | --- |
| [eventDiscoveryController.js](../backend/src/controllers/eventDiscoveryController.js) | Discovery HTTP adapters and private cache/error handling. |
| [eventReuseController.js](../backend/src/controllers/eventReuseController.js) | Draft-copy HTTP response and errors. |
| [eventDiscoveryService.js](../backend/src/services/eventDiscoveryService.js) | Validated filters, cursors, active-host visibility, selected events, ID lookups, random samples. |
| [eventDiscovery.ts](../mobile/src/api/eventDiscovery.ts) | Typed page, selection, ID lookup, and surprise requests. |
| [CategoryBoxes.tsx](../mobile/src/components/CategoryBoxes.tsx) | Accessible category selection boxes and All. |
| [PreferenceOnboardingGate.tsx](../mobile/src/components/PreferenceOnboardingGate.tsx) | First-login setup route and initial preference loading/retry. |
| [PreferencesContext.tsx](../mobile/src/context/PreferencesContext.tsx) | Account-scoped shared preference state with stale-response guards. |
| [This document](discovery-preferences-and-event-reuse.md) | Behavior, workflow, file inventory, and manual review notes. |

## Modified files

| File | Summary |
| --- | --- |
| [UserPreferences.js](../backend/src/models/UserPreferences.js) | Required/completed/skipped first-login setup fields; existing accounts default exempt. |
| [authService.js](../backend/src/services/authService.js) | Create new-account preference setup state in the signup transaction. |
| [settingsService.js](../backend/src/services/settingsService.js) | Return setup status and atomically complete or skip setup. |
| [settingsController.js](../backend/src/controllers/settingsController.js) | Setup completion HTTP adapter. |
| [settings.js](../backend/src/routes/settings.js) | Authenticated setup endpoint. |
| [events.js](../backend/src/routes/events.js) | Discovery and owner-only reuse endpoints before ID routes. |
| [eventService.js](../backend/src/services/eventService.js) | Export the shared serializer so discovery retains existing photo/audience/friend/ticket DTOs. |
| [eventDraftService.js](../backend/src/services/eventDraftService.js) | Owner-fenced draft copies with fresh photos and no copied relationships. |
| [events.ts](../mobile/src/api/events.ts) | Draft-reuse API helper; retain the old list helper for compatibility. |
| [settings.ts](../mobile/src/api/settings.ts) | Setup status types and completion API. |
| [EventsContext.tsx](../mobile/src/context/EventsContext.tsx) | Bounded public pool and independent personal/saved-plan reads. |
| [AppNavigator.tsx](../mobile/src/navigation/AppNavigator.tsx) | Preference provider/setup gate and guarded reuse-to-editor navigation. |
| [HomeScreen.tsx](../mobile/src/screens/event/HomeScreen.tsx) | Preferred-category defaults, temporary boxes, bounded recommendations. |
| [SearchScreen.tsx](../mobile/src/screens/event/SearchScreen.tsx) | Server pages, budget field, paging/retry/loading/empty states; preserve stores and ownership controls. |
| [ItineraryScreen.tsx](../mobile/src/screens/event/ItineraryScreen.tsx) | Fetch five server-sampled outings while retaining the full assistant and itinerary actions. |
| [EventHostDetailsScreen.tsx](../mobile/src/screens/host/EventHostDetailsScreen.tsx) | Reuse button, busy guard, and relevant error feedback. |
| [PreferencesScreen.tsx](../mobile/src/screens/settings/PreferencesScreen.tsx) | Reuse existing preference controls for optional first-login setup and publish saved changes to shared state. |

## Verification and manual review

TypeScript compilation and changed-backend syntax checks passed. Android
Metro/Hermes export passed with 1,405 modules and 54 assets. Source review covered
cursor boundaries, active hosts, stale requests, old-account compatibility,
concurrent setup completion, source preservation, and saved-plan availability.
No automated functional tests, app launches, API/database writes, or provider
calls were performed. No new dependencies or native configuration were required.

Restart the backend and reload mobile. For manual review:

1. Save category preferences, visit Home, and change boxes temporarily; confirm
   Settings choices and other Home sections are retained.
2. Browse Search Next/Previous, then change text, category, ownership, and budget
   filters. Check blank, zero, decimals, and invalid amounts on field exit.
3. Open archived/cancelled and draft host events, reuse them, and verify a new
   private unscheduled copy opens while the original and history remain.
4. Create a new account and log in. Save or skip preferences, then log out/in;
   setup should not repeat. Existing accounts should open their usual screens.
5. Open saved plans outside the first discovery page and use Surprise Me;
   current details and availability should remain correct.
