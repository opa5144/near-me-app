# Compact Plan layout and full-screen Surprise Me

Updated December 6, 2026. These changes follow the completed accessibility merge.

## Main Plan page

The main timeline is the chronological view of actual attending registrations.
It starts at the earliest event day from today onward. Past day keys are excluded
even when an overnight event that started yesterday is still running. The day
calendar also disables days without attending events. Local timers handle event
endings and midnight while the page remains open.

Share and Calendar sit to the right of Attending Day. The attending-event cards
appear directly below this row. The extra ATTENDING EVENTS heading, main RSVP All/
Save action strip, and repeated date/event-count banner were removed.

The separate Smart Plan button and its explanatory text were removed. The
assistant heading/title, budget choices, and saved-category preference control
remain. Surprise Me! now fills the available row.

Saved Itineraries remain below the daily list. Existing records, expansion,
selection, deletion, naming, and saved-day actions remain accessible separately
from the designated attending view.

## Surprise Me flow

The full-width button opens a full-screen navigation route. Its calendar is
inline above the generated events. Opening starts with today; selecting another
day generates a plan for that day. Past dates cannot be selected or submitted.
Generate again offers another bounded candidate sample.

Generation retains the existing total budget, category preferences, four-stop
limit, and travel-check policy. The backend applies the chosen date before
sampling at most 15 candidates. Calendar keys match events' venue start dates;
display dates remain MM/DD/YYYY.

Swipe left to remove an event from the draft. An accessible Remove button offers
the same action. Removal does not cancel an existing registration. Vertical
scrolling and event-card taps are retained. Tapping an event opens the existing
details route; Back returns to the same selected date and remaining draft.
Fresh event details update surviving IDs without restoring removed rows.

Attend is fixed beneath the scroll area, with safe-area padding. It skips
existing registrations and rechecks the remaining event details, selected day,
registration deadline, availability, and total price before writing. It uses the
normal registration writer, retaining ticket, notification, duplicate, and
check-in rules. It never marks users as actually checked in.

Successful registrations are retained if another item fails; the overlay stays
open with error feedback and refreshed choices for retry. Full success returns
to the requested attending day on the main page. Previewing or closing a draft
does not register any events.

Save plan and Maps remain available above the generated list. Saved plans use
the existing account-scoped storage. Generation is cancellable, late responses
are ignored, and opening details does not regenerate the draft.

## Files modified

| File | Responsibility |
| --- | --- |
| [ItineraryScreen.tsx](../mobile/src/screens/event/ItineraryScreen.tsx) | Compact attending-day layout, future-day filtering, full-width Surprise entry, inline Share/Calendar, and separate saved-plan controls. |
| [AppNavigator.tsx](../mobile/src/navigation/AppNavigator.tsx) | Full-screen Surprise route, details navigation, and return-to-attending-day request. |
| [DatePickerField.tsx](../mobile/src/components/DatePickerField.tsx) | Apply bounds to marked dates, touch, opening state, month navigation, and Done; retain optional date clearing. |
| [Friend/day-plan notes](friend-day-copy-and-daily-plans.md) | Update earlier planning descriptions to match this flow. |

## Files created

| File | Responsibility |
| --- | --- |
| [SurprisePlanScreen.tsx](../mobile/src/screens/event/SurprisePlanScreen.tsx) | Inline calendar, generated draft, fixed Attend footer, details return, registration checks, save, Maps, loading, and error handling. |
| [surprisePlanning.ts](../mobile/src/utils/surprisePlanning.ts) | Reusable budget/preferences rules, day-specific candidate selection, cancellation, and travel checks. |
| [SwipeToRemoveEvent.tsx](../mobile/src/components/SwipeToRemoveEvent.tsx) | Horizontal swipe and accessible removal action, preserving event taps and vertical scrolling. |
| [This document](compact-plans-and-surprise-overlay.md) | Behavior, file inventory, and manual review notes. |

## Verification

TypeScript, Git whitespace checks, and Android Metro/Hermes export passed. No
functional tests, app launches, database/API requests, or provider calls were run.
No backend, schema, dependency, native configuration, credential, or existing
database record changes were required. Reload mobile to use the updated flow.

For manual review:

1. Open Plan with events on several days. Check the earliest eligible attending
   day, disabled past/non-event dates, inline Share/Calendar, and immediate cards.
2. Open Surprise Me and choose today and a future day. Check budget/preferences,
   empty/error cases, Generate again, and the fixed Attend button while scrolling.
3. Swipe/remove an event, open another event's details, and return. The removed
   item should stay removed, and the selected date should stay the same.
4. Attend a plan with an existing registration. Check only new registrations are
   added and Plan opens on that day. Check normal ticket/notification behavior.
5. Check an unavailable event or failed registration does not erase successful
   registrations; retry should skip choices already saved.
6. Save a generated plan and check saved-plan expansion, selection, naming,
   deletion, and day actions. Check Maps and daily Share/Calendar still work.
7. Check Android Back, screen-reader removal controls, large text, midnight, and
   an event ending while its plan is open.
