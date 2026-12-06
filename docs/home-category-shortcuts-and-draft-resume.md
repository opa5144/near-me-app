# Home category shortcuts and draft resume

Updated December 6, 2026.

## Behavior

Home category cards now navigate to Search instead of changing Home filters.
Each card has a bundled photo covering the full card, a dark overlay, and a bold
white category name. Preferred categories appear first. Saved preferences still
personalize Top Picks.

A category tap opens Events search with just that category selected on page 1.
All opens all event categories. Previous text, price, and Hide my events filters
are cleared for this explicit shortcut. Repeated taps work, while ordinary Search
tab visits preserve the user's manual filters. Old requests are cancelled or
ignored while a new shortcut is applied.

Hosts resume an existing draft through Resume Draft. The editor retains the
original ID, photos, details, and saved schedule; dates can be corrected before
publishing. Archived/cancelled events still offer Reuse as New Draft, which
creates a separate unscheduled draft. The backend rejects copying a draft and
directs the host to resume it. Ownership and account checks remain in the service.

## Files modified

| File | Change |
| --- | --- |
| [CategoryBoxes.tsx](../mobile/src/components/CategoryBoxes.tsx) | Full-cover photo navigation cards with readable names and accessible button labels. |
| [HomeScreen.tsx](../mobile/src/screens/event/HomeScreen.tsx) | Category shortcuts ordered by preferences; Top Picks use saved preferences. |
| [AppNavigator.tsx](../mobile/src/navigation/AppNavigator.tsx) | Send a uniquely numbered category request to the Search tab. |
| [SearchScreen.tsx](../mobile/src/screens/event/SearchScreen.tsx) | Consume each shortcut once, reset to page 1, and prevent stale searches from replacing its results. |
| [EventHostDetailsScreen.tsx](../mobile/src/screens/host/EventHostDetailsScreen.tsx) | Resume Draft opens the existing editor; copy action applies only to archived/cancelled events. |
| [eventDraftService.js](../backend/src/services/eventDraftService.js) | Reject draft copying; retain archived/cancelled copy behavior. |
| [Discovery documentation](discovery-preferences-and-event-reuse.md) | Bring Home and draft behavior descriptions and manual review steps up to date. |

## Files created

| File | Purpose |
| --- | --- |
| [music.jpg](../mobile/assets/categories/music.jpg) | Music and All card cover. |
| [dance.jpg](../mobile/assets/categories/dance.jpg) | Dance card cover. |
| [food.jpg](../mobile/assets/categories/food.jpg) | Food card cover. |
| [film.jpg](../mobile/assets/categories/film.jpg) | Film card cover. |
| [workshop.jpg](../mobile/assets/categories/workshop.jpg) | Workshop card cover. |
| [art.jpg](../mobile/assets/categories/art.jpg) | Art card cover. |
| [sources.json](../mobile/assets/categories/sources.json) | Photo sources, license references, original project paths, and integrity hashes. |
| [This document](home-category-shortcuts-and-draft-resume.md) | Behavior, file inventory, and review notes. |

These six optimized photos were recovered from images previously used in this
project. Their combined size is about 694 KiB. They illustrate categories and
remain available without a remote photo request.

## Verification

TypeScript compilation, backend JavaScript syntax, and Git whitespace checks
passed. Android Metro/Hermes export passed with 1,412 modules and 60 assets,
including all six category covers. The itinerary screen is unchanged.

No functional tests, app launches, database writes, or provider calls were run.
No dependencies or native configuration changed. Restart the backend and reload
mobile to pick up these changes.

For manual review:

1. Tap each Home category and All. Check the Search category, Events mode, and
   page 1; check the labels and photo crops on the device.
2. Apply text, price, ownership, and page filters in Search, then open a Home
   shortcut again. Check that only the requested category applies. Visit Search
   normally and confirm manual choices remain until another shortcut is used.
3. Resume a draft, save it, and reopen it. Confirm it is the original draft with
   its photos and schedule. Repeat with a draft whose saved date has passed;
   correct its dates before publishing.
4. Reuse an archived/cancelled event. Confirm a new private draft opens and the
   original event and its history remain.
