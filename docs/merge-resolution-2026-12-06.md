# Merge resolution — December 6, 2026

Resolved the paused merge between local `e3b359d` and incoming `0609138`.
Both histories and their features are retained. A verified recovery bundle,
working files, index, merge metadata, and all three itinerary conflict versions
were saved before editing under the ignored directory
`backend/.local-backups/before-itinerary-merge-2026-12-06T22-35-43-146Z/`.

## Functionality and design preserved

- The full Smart Itinerary Assistant heading, introduction, and description,
  plus incoming guidance about preferences and budgets.
- Incoming total-plan budget choices: Any, Free, $25, $50, and $100.
- Incoming Use my preferences control, Smart/Surprise travel checks, full-plan
  Google Maps button, timeline styling, and time markers.
- Existing saved-itinerary selection, expansion, deletion, naming, and save modal;
  Reset View, loading/retry feedback, errors underneath inputs, and action guards.
- Existing RSVP All, Share, Calendar, QR/ticket rules, Search pagination/budget,
  Home category boxes, event reuse, and first-login preference setup.
- Incoming System Default/light/dark controls and Home welcome-text styling.

The screen combines the incoming presentation and controls with the current
account-scoped storage and event-availability safeguards. No assistant section or
existing action was removed to resolve the conflict.

## Integration fixes

Preferences come from the shared account preference state and refresh on focus.
Budget calculations use canonical numeric prices and integer cents; unreadable
legacy amounts are not silently treated as free under a selected budget.

Surprise Me retains bounded server discovery. Its category and per-event price
constraints apply before sampling up to 15 candidates, followed by the incoming
total-budget and travel checks. The final generated plan is remembered without
reinstating a full public-event download. Original signal-only Surprise requests
remain compatible and still return five candidates by default.

Route checks carry cancellation through the optional provider request, which
times out after eight seconds and retains the incoming local-estimate fallback.
Late/unmounted results cannot overwrite another plan. Maps verification is tied
to the current event IDs, schedules, and locations; changing those facts or
selecting/resetting a saved plan invalidates stale verification.

The selected theme remains system/light/dark. A separate resolved `isDark` value
keeps navigation, status-bar icons, and itinerary colors aligned with system dark
mode. Existing theme palettes and Display controls remain.

## Files changed

| File | Summary |
| --- | --- |
| [ItineraryScreen.tsx](../mobile/src/screens/event/ItineraryScreen.tsx) | Combine assistant/design and incoming budget/preferences/Maps controls with current data, save, and action safeguards. |
| [routeFeasibility.ts](../mobile/src/utils/routeFeasibility.ts) | Retain incoming route algorithms, estimates, cache, policies, and Maps URL builder; add cancellation and bounded provider waits. |
| [eventDiscovery.ts](../mobile/src/api/eventDiscovery.ts) | Compatible optional filters for bounded random candidates. |
| [eventDiscoveryController.js](../backend/src/controllers/eventDiscoveryController.js) | Pass plain query filters to the Surprise service. |
| [eventDiscoveryService.js](../backend/src/services/eventDiscoveryService.js) | Validate/apply candidate filters before random sampling, preserving existing defaults and visibility rules. |
| [ThemeContext.tsx](../mobile/src/context/ThemeContext.tsx) | Retain incoming system appearance and expose resolved darkness without changing the selected preference. |
| [theme.ts](../mobile/src/data/theme.ts) | Retain incoming device-aware palette selection. |
| [App.tsx](../mobile/App.tsx) | Match navigation and status bar to resolved appearance. |
| [DisplayScreen.tsx](../mobile/src/screens/settings/DisplayScreen.tsx) | Retain incoming system-theme display behavior. |
| [HomeScreen.tsx](../mobile/src/screens/event/HomeScreen.tsx) | Retain incoming welcome-text sizing alongside current category recommendations and all Home sections. |
| [This document](merge-resolution-2026-12-06.md) | Resolution, preservation, and file inventory. |

## Validation and manual review

- TypeScript compilation passed.
- Changed backend JavaScript passed syntax checks.
- Android Metro/Hermes export passed.
- Independent source review found no remaining integration blockers.
- No functional tests, app launches, Maps/provider requests, or database writes
  were performed. No dependencies or credentials were changed.

Restart the backend and reload mobile before manual review. Check the assistant,
budget/preferences options, generated Maps routes, saved-plan actions, and
System Default on light and dark devices. The incoming travel checks use local
estimates when their optional routing key is absent or the provider is unavailable;
this merge did not configure a routing account or verify real-world travel times.
