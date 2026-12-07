# Friend schedule copying and daily plans

Updated December 6, 2026.

The subsequent [compact Plan and Surprise Me overlay update](compact-plans-and-surprise-overlay.md)
replaces the separate Smart Plan button and moves discovery generation into its
own full-screen flow. Friend schedule copying remains as described here.

## Behavior

Accepted friends' profiles have a **Copy Day's Schedule** button immediately
below Follow. It opens a full-screen overlay, with a calendar overlay for choosing
one of the friend's available attending-event days. The preview uses actual
database registrations, including events outside the current Search page.
Interested-only events are excluded.

**Add to Attending** copies the chosen day's registrations. The backend checks
friendship, blocks, active accounts, the friend's current attending choice, event
availability, and the registration deadline again for each event. Existing
attending registrations are skipped. Closed registrations and changed/unavailable
events are skipped. The result reports additions and skips. A later failure can
return partial progress; retrying skips registrations already saved.

Registration uses the existing selection service, so ordinary ticket issuance,
notification facts, audience counts, and unique-selection rules still apply.
Copying does not transfer a friend's checked-in attendance, ratings, or interested
flag. Existing interest on the current user's own registration is retained.
Friendship and follow behavior are unchanged; no follow backfill was performed.

The ordinary **Plan** timeline shows attending events only, initially on the
earliest available event day from today onward. A calendar opens from the day
control. Past days and days without events are disabled. Ended events disappear
while the screen stays open, and the day falls back to the earliest remaining
event day if necessary. Share and Calendar are beside the day control, followed
immediately by the day's events.

Existing saved plans remain accessible below the daily attending list, with their
own day selection and Save/RSVP/Share/Calendar controls. Existing saved records are
not rewritten simply by opening them.

**Surprise Me!** opens a full-screen calendar and generated event list. Choosing
today or a future day requests up to 15 matching candidates, then applies the
existing total budget, category preferences, and travel checks. Date and
registration-availability filters run before the backend samples candidates.
Users can remove draft events by swiping left, open details and return to their
draft, and use the fixed Attend button to register. A date with no matches shows
an error under the control. Past-day selection is blocked.

The separate **Smart Plan** button is removed: the ordinary timeline already
provides the chronological attending view. The assistant heading remains, with
Surprise Me guidance and the existing budget/preferences choices.

Calendar Done confirms the temporary date; Cancel and Android Back discard it.
Display dates remain MM/DD/YYYY. Requests and calendar keys use YYYY-MM-DD.
Events are grouped by their start day in the venue's timezone, matching the
event's displayed date rather than slicing a UTC timestamp.

## Backend workflow

Routes attach authentication, controllers handle HTTP, and services receive
plain values and enforce rules through models. Services do not receive Express
request or response objects.

| Endpoint | Purpose |
| --- | --- |
| GET /api/friends/:friendId/schedule?date=YYYY-MM-DD | Private friend attending preview and available dates; defaults to earliest day. |
| POST /api/friends/:friendId/schedule/copy | Copy the selected date's registrations and return added IDs/skipped reasons. |
| GET /api/events/surprise?date=YYYY-MM-DD | Existing bounded Surprise endpoint with an optional date filter. |

The copy service uses a snapshot for the initial candidates, then a separate
transaction per event. It fences the user, friend, and event host and rechecks
the relationship and event before writing. One unavailable event does not undo
the rest of the day's successful registrations. Private schedule responses are
not cached. Existing Surprise callers without a date remain compatible.

## Files modified

| File | Change |
| --- | --- |
| [friends.js](../backend/src/routes/friends.js) | Authenticated friend schedule preview/copy endpoints. |
| [eventDiscoveryService.js](../backend/src/services/eventDiscoveryService.js) | Strict optional calendar date and registration-open filtering before Surprise sampling. |
| [friends.ts](../mobile/src/api/friends.ts) | Typed preview/copy requests, event normalization, and longer timeout for a day's registrations. |
| [eventDiscovery.ts](../mobile/src/api/eventDiscovery.ts) | Optional Surprise date query. |
| [PublicProfileScreen.tsx](../mobile/src/screens/settings/PublicProfileScreen.tsx) | Accepted-friend schedule button below Follow and full-screen overlay entry. |
| [ItineraryScreen.tsx](../mobile/src/screens/event/ItineraryScreen.tsx) | Daily attending view, selectable event days, date-first Surprise generation, and loading/expiry/error handling. |
| [DatePickerField.tsx](../mobile/src/components/DatePickerField.tsx) | Optional allowed dates, disabled non-event days, and externally opened calendar support. Existing form pickers retain their default behavior. |

## Files created

| File | Purpose |
| --- | --- |
| [friendScheduleService.js](../backend/src/services/friendScheduleService.js) | Private schedule reads, venue-day grouping, fenced copy writes, and partial-progress handling. |
| [friendScheduleController.js](../backend/src/controllers/friendScheduleController.js) | HTTP responses, cache headers, and safe error/progress responses. |
| [CopyFriendScheduleOverlay.tsx](../mobile/src/components/CopyFriendScheduleOverlay.tsx) | Full-screen preview, date selection, registration statuses, results, and retry handling. |
| [EventDayPicker.tsx](../mobile/src/components/EventDayPicker.tsx) | Shared calendar interface for attending days, friend schedules, and Surprise Me. |
| [eventDay.ts](../mobile/src/utils/eventDay.ts) | Venue-timezone calendar keys and default local date. |
| [This document](friend-day-copy-and-daily-plans.md) | Behavior, file inventory, and manual review notes. |

## Verification and manual review

TypeScript, changed backend JavaScript syntax, Git whitespace checks, and Android
Metro/Hermes export passed. No functional tests, app launches, API/database
requests, or provider calls were performed. No schema migration, automatic
registration, friendship/follow change, dependency, or native change was needed.

Restart the backend and reload mobile. For manual review:

1. Open an accepted friend's profile, then Copy Day's Schedule. Check available
   dates and attending-only events. Confirm a different calendar date, then check
   Cancel and Android Back preserve the last confirmed date.
2. Copy a day with an existing registration and a new one. Check additions/skips,
   the attending list, normal registration notification/ticket behavior, and a
   repeated copy. Confirm closed registrations cannot be added.
3. Check a non-friend cannot access the schedule, including after a friendship is
   removed or blocked while the preview is open.
4. Open Plan with attending and interested events on several days. Check that
   the ordinary timeline contains attending only, defaults to the earliest day,
   and greys out non-event days. Check an event expiring while the screen is open.
5. Open Surprise Me and choose a date. Check that results belong to that venue
   date, past dates cannot be selected, removed items stay removed after opening
   details and returning, and Attend stays visible while the list scrolls.
6. Check saved itineraries and their own Save/Share/RSVP/Calendar controls, the
   daily toolbar, and Surprise Me's Save plan/Maps actions remain accessible.
