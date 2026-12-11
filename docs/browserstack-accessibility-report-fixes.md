# Accessibility report review and fixes

Reviewed the supplied `AppA11y_mobile_Workflow.csv` from December 11, 2026: 91 occurrences across 33 scans, representing 31 report-deduplicated findings (4 critical, 25 serious, 2 moderate). The CSV was read without modifying it. Findings below use the report's scan number and issue index.

## Source changes

| File | Change |
| --- | --- |
| [app.json](../mobile/app.json) | Allows device orientation changes; retains the working HTTPS API address. |
| [Android manifest](../mobile/android/app/src/main/AndroidManifest.xml) | Removes the native portrait lock. |
| [AccessibleModal.tsx](../mobile/src/components/AccessibleModal.tsx) | Allows portrait and landscape on iOS overlays unless a caller specifies otherwise; preserves dismissal and motion preferences. |
| [SelectionOverlay.tsx](../mobile/src/components/SelectionOverlay.tsx) | Respects landscape side safe areas. |
| [CategoryBoxes.tsx](../mobile/src/components/CategoryBoxes.tsx) | Places category names on an opaque dark backing and replaces whole-tile opacity feedback with border feedback. Photos remain visible. |
| [EventCard.tsx](../mobile/src/components/EventCard.tsx) | Enlarges and strengthens attendance text within the existing footer; retains scalable card layouts. |
| [NotificationInbox.tsx](../mobile/src/components/NotificationInbox.tsx) | Gives each repeated notification action its own context and exposes saving/disabled state. |
| [FriendAvatarStack.tsx](../mobile/src/components/FriendAvatarStack.tsx) | Includes the visible friend count in its accessible name. |
| [PhotoCollection.tsx](../mobile/src/components/PhotoCollection.tsx) | Removes duplicate image announcements inside named photo buttons, distinguishes cover/gallery/viewer, and names photo navigation explicitly. Keeps offscreen photos out of focus and measures the viewer inside safe areas. |
| [EventDetailsScreen.tsx](../mobile/src/screens/event/EventDetailsScreen.tsx) | Matches host/calendar/map action names to visible text and lets narrow/enlarged layouts wrap. |
| [EventHostScreen.tsx](../mobile/src/screens/host/EventHostScreen.tsx) | Matches tab names/counts to their visible labels and separates assistant explanatory text from the named action. |
| [UserProfileScreen.tsx](../mobile/src/screens/settings/UserProfileScreen.tsx) | Includes the visible biography in its edit action's accessible name. |
| [SearchScreen.tsx](../mobile/src/screens/event/SearchScreen.tsx) | Uses contextual Previous page/Next page actions and allows pagination controls to wrap. |

## Every report-deduplicated finding

"Changed" means the relevant source was corrected, not that a new device scan passed. "Recheck" means current source does not explain the captured result. Repeated occurrences share their underlying component fix.

| Scan / issue | Report finding | Disposition |
| --- | --- | --- |
| 1 / 1 | Orientation lock | Changed app configuration, Android manifest, and shared modal defaults. |
| 1 / 2 | Two-dimensional scrolling (experimental) | Manual review needed. Home has separate horizontal category/recommendation rails inside its vertical page; no confirmed outer-page horizontal overflow was found. Rails are retained. |
| 1 / 3 | Attendance count contrast | Increased shared EventCard count text from 9 to 11, with semibold weight. Current muted-on-white color is 5.20:1; recheck rendered glyphs. |
| 2 / 2 | Duplicate View event labels | Changed notification action names to include their notification context. |
| 2 / 3 | Duplicate Mark read labels | Changed notification read/unread names to include their notification context. |
| 6 / 3 | 1 friend missing from name | Changed FriendAvatarStack to include its visible label. |
| 8 / 3 | Food category contrast | Changed image caption to white on opaque dark, approximately 16.47:1. Pressing no longer fades the label. |
| 11 / 2 | Two-dimensional scrolling (experimental) | Manual review needed. Event details include intentional photo rails. Text/control wrapping and photo-viewer sizing were improved; no blanket dismissal of this finding. |
| 11 / 3 | Hosted by label mismatch | Changed accessible name to the visible Hosted by text; profile purpose is in the hint. |
| 11 / 4 | Add to Calendar label mismatch | Changed name to include the exact visible action and event title. |
| 11 / 5 | Event description contrast (needs review) | Recheck. Current source uses muted text on the page background, approximately 4.89:1; the captured near-white foreground is unexplained. |
| 12 / 2 | Attendance count contrast | Same shared count readability change as 1 / 3. |
| 13 / 5 | Duplicate photo 1 image labels | Changed named photo controls to hide redundant child images and distinguish cover/gallery/full-screen context. |
| 14 / 2 | Ambiguous Next | Changed to Next photo in viewer and Next page in Search. |
| 14 / 3 | Ambiguous Previous | Changed to Previous photo in viewer and Previous page in Search. |
| 15 / 2 | Free price contrast | Recheck. Current EventCard uses theme primary on surface (light 5.60:1), not captured blue #33B5E5. |
| 15 / 3 | Event title contrast | Recheck. Current EventCard title uses theme text on surface (light 16.47:1), not captured blue. |
| 15 / 4 | Stores and events contrast | Recheck. Current Search heading uses theme text; the captured near-white foreground differs. |
| 15 / 5 | Events selected filter contrast | Recheck. Current filter uses onPrimary over primary (light 5.60:1), not captured identical colors. |
| 15 / 6 | Mine badge contrast | Recheck. Current badge uses primary on surface (light 5.60:1), not captured white on white. |
| 15 / 7 | Results count contrast | Recheck. Current Search count uses muted over background (light 4.89:1), not captured near-white. |
| 17 / 2 | Attendance count contrast | Same shared count readability change as 1 / 3. |
| 25 / 2 | Host assistant label mismatch | Changed the card semantics so explanatory copy remains readable and the visible CTA names its action. |
| 26 / 4 | Archived (1) tab mismatch | Changed tab name to include the exact visible label/count; selection uses accessibilityState. |
| 26 / 5 | Archived Free price contrast | Recheck. Shared EventCard explicitly uses primary over surface, not captured white on white. |
| 26 / 6 | Archived $35.00 price contrast | Recheck. Same explicit shared price colors as 26 / 5. |
| 27 / 2 | INTERESTED count label contrast | Recheck. Current host metric uses muted over surface (light 5.20:1), not captured blue. |
| 27 / 3 | Active (21) tab mismatch | Changed tab name to include the exact visible label/count and expose selected state separately. |
| 27 / 5 | Host assistant label mismatch | Same shared card fix as 25 / 2; the report lists it separately. |
| 30 / 2 | Biography edit label mismatch | Changed edit action name to include the visible biography and supplied an edit hint. |
| 33 / 2 | Attendance count contrast | Same shared count readability change as 1 / 3. |

## Contrast and scrolling limits

The theme's current light/dark text pairs were checked by calculating luminance ratios. Text wrappers preserve authored colors. No source override was found that explains the report's blue #33B5E5, near-white headings, or white-on-white prices. These findings remain open for rendered-device review; they are not marked false positives. All contrast records say `isPotentiallyObscured=false`, so an overlay is not asserted as the cause.

Both scrolling findings are marked experimental. A nested horizontal component alone does not establish whether reading the page requires two-dimensional scrolling. Verify at narrow widths and increased system/app text sizes that complete text and controls remain reachable. Existing category shortcuts, galleries, event rails, calendar behavior, and navigation were preserved.

The label changes follow [W3C Label in Name guidance](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html). The remaining layout review follows [W3C Reflow guidance](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).

## Verification

Static TypeScript and Git whitespace checks passed. Android release compilation passed in 48 seconds. The rebuilt APK passed signature and native-library ZIP-alignment verification. Compiled MainActivity orientation is unspecified, the HTTPS-only policy remains applied, and the bundle contains the live API address plus the new photo/page navigation labels.

No unit/functional tests, app/device sessions, login/signup submissions, or database changes were performed for this review. A BrowserStack rescan of the rebuilt APK is still necessary to confirm the reported native findings. Delivery and connection details are maintained in [browserstack-test-apk.md](browserstack-test-apk.md).
