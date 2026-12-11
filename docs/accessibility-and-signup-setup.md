# Accessibility and signup setup

Implemented December 10, 2026.

## User flow

After a successful signup, the user is asked whether they want to adjust accessibility. **Yes** opens the accessibility page; **Not now** continues to login. Completing either path stores an account-specific completion marker locally. A storage failure offers retry and an explicit way to continue to login without saving the marker. Signup does not log the user in automatically. Existing category/city onboarding still runs after their first login.

**Settings → Accessibility** remains available later. It contains Default/125%/150% app text size, bold text, high contrast, motion preferences, a live preview, and reset. Changes apply immediately and save on this device. Device preferences apply to every account using this installation, including login/signup. They do not require a database collection, external service, or new package.

## Shared behavior

- Screen-reader names, hints, semantic roles, selected/checked/disabled states, heading focus, and form errors are supplied by app controls. TalkBack and VoiceOver are enabled through device settings.
- Native system text scaling remains enabled. The app multiplier is applied once to text and inputs; nested spans inherit their parent's scaling. Cards and password controls adapt at larger effective sizes.
- Light, dark, and system appearance use resolved palettes with readable foregrounds, stronger essential control borders, semantic error/success colors, and optional high contrast. Primary fills use their paired foreground instead of hardcoded white.
- Device reduced motion is always respected. The app can request additional reduction. Stack transitions, native overlays, photo-navigation scrolling, result scrolling, and swipe-reset animations follow the effective preference. Explicit buttons remain available alongside gestures.
- Calendars expose full date names and selected/unavailable states. Their text and time wheels scale; month buttons remain an alternative to swipes. Larger calendar grids can scroll horizontally rather than shrink text. Existing date restrictions and cancellation behavior remain intact.
- Validation rules and timing remain unchanged: field exit or overlay confirmation, with errors underneath the relevant field.

## Persistence and recovery

`AccessibilityContext` validates versioned AsyncStorage values, serializes writes, and prevents stale storage reads from replacing newer choices. Load/save errors are visible with retry. Native motion and iOS Bold Text changes are observed while the app runs and refreshed when it returns to the foreground. Preferences are not synced between devices.

## Validation performed

- Static TypeScript: `node node_modules/typescript/bin/tsc --noEmit` — passed.
- Android Metro/Hermes export — passed, with output under ignored `mobile/.expo/accessibility-export`.
- Git whitespace check — passed.

No app flows, functional tests, API requests, provider calls, or database writes were run. Device checks remain manual: both signup choices; returning to Settings; persistence after reopening; TalkBack/VoiceOver navigation and Android Back; forms and errors; large system text combined with each app size; both themes and high contrast; date/time controls; reduced motion. These static checks do not establish full accessibility conformance.

## Files

The inventory below includes the new infrastructure and every existing file connected to it. Many existing screens only switch their text/input/modal imports to the shared accessibility components; their data and business logic are retained.

| Status | File | Summary |
| --- | --- | --- |
| Modified | [mobile/App.tsx](../mobile/App.tsx) | Loads accessibility preferences before showing auth/app screens; places the provider above the theme. |
| Modified | [mobile/src/components/AcceptRequestCard.tsx](../mobile/src/components/AcceptRequestCard.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds. |
| Created | [mobile/src/components/AccessibilityOnboarding.tsx](../mobile/src/components/AccessibilityOnboarding.tsx) | One-time post-signup prompt, optional setup, account-specific completion and storage-failure fallback. |
| Created | [mobile/src/components/AccessibleCalendar.tsx](../mobile/src/components/AccessibleCalendar.tsx) | Scalable calendar dates/header, full date labels, disabled/selected states and month navigation. |
| Created | [mobile/src/components/AccessibleModal.tsx](../mobile/src/components/AccessibleModal.tsx) | Shared reduced-motion modal with native Back handling and an accessible escape/isolation container. |
| Created | [mobile/src/components/AccessibleText.tsx](../mobile/src/components/AccessibleText.tsx) | Shared scalable/bold native text with nested-span inheritance and forwarded refs. |
| Created | [mobile/src/components/AccessibleTextInput.tsx](../mobile/src/components/AccessibleTextInput.tsx) | Shared scalable/bold native input with ordinary props and native refs. |
| Modified | [mobile/src/components/AppButton.tsx](../mobile/src/components/AppButton.tsx) | Named buttons, hints/states, usable targets and readable primary/secondary colors. |
| Modified | [mobile/src/components/AppText.tsx](../mobile/src/components/AppText.tsx) | Typography variants built on accessible text without double-scaling nested spans. |
| Modified | [mobile/src/components/AppTextInput.tsx](../mobile/src/components/AppTextInput.tsx) | Labels, error hints, native refs, visible borders and adaptable password toggles. |
| Modified | [mobile/src/components/BottomTabBar.tsx](../mobile/src/components/BottomTabBar.tsx) | Named tabs, selected state, hints and flexible label height. |
| Modified | [mobile/src/components/BusinessHoursEditor.tsx](../mobile/src/components/BusinessHoursEditor.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/CategoryBoxes.tsx](../mobile/src/components/CategoryBoxes.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/CategoryPickerField.tsx](../mobile/src/components/CategoryPickerField.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/CheckInOverlay.tsx](../mobile/src/components/CheckInOverlay.tsx) | Uses shared scalable text and inputs and reduced-motion overlays; retains existing behavior. |
| Modified | [mobile/src/components/ContentTypeFilter.tsx](../mobile/src/components/ContentTypeFilter.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/components/CopyFriendScheduleOverlay.tsx](../mobile/src/components/CopyFriendScheduleOverlay.tsx) | Uses shared scalable text and reduced-motion overlays; retains existing behavior. |
| Modified | [mobile/src/components/DatePickerField.tsx](../mobile/src/components/DatePickerField.tsx) | Accessible calendar integration while retaining bounds, year selection and temporary selections. |
| Modified | [mobile/src/components/EventCard.tsx](../mobile/src/components/EventCard.tsx) | Readable event summary and cards that grow for system/app text sizes. |
| Modified | [mobile/src/components/EventInviteCard.tsx](../mobile/src/components/EventInviteCard.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/EventInvitesPanel.tsx](../mobile/src/components/EventInvitesPanel.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/EventRatingForm.tsx](../mobile/src/components/EventRatingForm.tsx) | Scalable rating options, visible bounds and combined system/app layout sizing. |
| Modified | [mobile/src/components/EventRatingSummary.tsx](../mobile/src/components/EventRatingSummary.tsx) | Scalable host rating counts and combined system/app layout sizing. |
| Modified | [mobile/src/components/EventTicket.tsx](../mobile/src/components/EventTicket.tsx) | Uses shared scalable text and reduced-motion overlays; retains existing behavior. |
| Modified | [mobile/src/components/EventTicketModeField.tsx](../mobile/src/components/EventTicketModeField.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/components/FieldError.tsx](../mobile/src/components/FieldError.tsx) | Scalable error text with alert/live-region semantics and resolved error color. |
| Modified | [mobile/src/components/FriendActionButton.tsx](../mobile/src/components/FriendActionButton.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/components/FriendAvatarStack.tsx](../mobile/src/components/FriendAvatarStack.tsx) | Appropriate action/text role and decorative avatar handling. |
| Modified | [mobile/src/components/FriendRequestCard.tsx](../mobile/src/components/FriendRequestCard.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/ImageUploader.tsx](../mobile/src/components/ImageUploader.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/InviteFriendsModal.tsx](../mobile/src/components/InviteFriendsModal.tsx) | Uses shared scalable text and reduced-motion overlays; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/components/LocationInputField.tsx](../mobile/src/components/LocationInputField.tsx) | Named address combobox, suggestion roles/states and flexible input bounds. |
| Modified | [mobile/src/components/MostPopularEventCard.tsx](../mobile/src/components/MostPopularEventCard.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/components/NotificationBell.tsx](../mobile/src/components/NotificationBell.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/components/NotificationInbox.tsx](../mobile/src/components/NotificationInbox.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/PhotoCollection.tsx](../mobile/src/components/PhotoCollection.tsx) | Scalable labels, motion-aware viewer modal and photo-navigation scrolling. |
| Modified | [mobile/src/components/PhotoPickerField.tsx](../mobile/src/components/PhotoPickerField.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/components/PriceInputField.tsx](../mobile/src/components/PriceInputField.tsx) | Named currency field, error/help hints and flexible visible input bounds. |
| Modified | [mobile/src/components/SavedItinerariesSection.tsx](../mobile/src/components/SavedItinerariesSection.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds with resolved error colors. |
| Modified | [mobile/src/components/SaveItineraryModal.tsx](../mobile/src/components/SaveItineraryModal.tsx) | Uses shared scalable text and inputs and reduced-motion overlays; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/components/ScreenHeader.tsx](../mobile/src/components/ScreenHeader.tsx) | Heading semantics and screen-reader focus once per screen entry. |
| Modified | [mobile/src/components/SearchBar.tsx](../mobile/src/components/SearchBar.tsx) | Persistent search name, scalable input, visible border and flexible height. |
| Modified | [mobile/src/components/SelectionOverlay.tsx](../mobile/src/components/SelectionOverlay.tsx) | Shared motion-aware modal, heading focus and accessible Done/Cancel navigation. |
| Modified | [mobile/src/components/StoreCard.tsx](../mobile/src/components/StoreCard.tsx) | Readable store summary and cards that grow for system/app text sizes. |
| Modified | [mobile/src/components/SwipeToRemoveEvent.tsx](../mobile/src/components/SwipeToRemoveEvent.tsx) | Reduced-motion reset and scalable explicit Remove action. |
| Modified | [mobile/src/components/TimePickerField.tsx](../mobile/src/components/TimePickerField.tsx) | Scaled wheel geometry, full-opacity labels and checked time choices. |
| Created | [mobile/src/context/AccessibilityContext.tsx](../mobile/src/context/AccessibilityContext.tsx) | Device preferences, validated local persistence, serialized saves, and native motion/bold settings. |
| Modified | [mobile/src/context/ThemeContext.tsx](../mobile/src/context/ThemeContext.tsx) | Resolves accessibility palettes together with light/dark/system appearance. |
| Modified | [mobile/src/data/theme.ts](../mobile/src/data/theme.ts) | Default/high-contrast palettes and paired primary, error, success, and control colors. |
| Modified | [mobile/src/navigation/AppNavigator.tsx](../mobile/src/navigation/AppNavigator.tsx) | Accessibility route, reduced-motion stack transitions, shared text, and action roles. |
| Modified | [mobile/src/screens/auth/LoginScreen.tsx](../mobile/src/screens/auth/LoginScreen.tsx) | Uses shared scalable text; retains existing behavior with resolved error colors. |
| Modified | [mobile/src/screens/auth/SignupScreen.tsx](../mobile/src/screens/auth/SignupScreen.tsx) | Offers accessibility setup after successful account creation; scalable feedback. |
| Modified | [mobile/src/screens/event/EventDetailsScreen.tsx](../mobile/src/screens/event/EventDetailsScreen.tsx) | Shared motion-aware overlays, scalable text and event/host headings. |
| Modified | [mobile/src/screens/event/HomeScreen.tsx](../mobile/src/screens/event/HomeScreen.tsx) | Scalable text and named search links. |
| Modified | [mobile/src/screens/event/ItineraryScreen.tsx](../mobile/src/screens/event/ItineraryScreen.tsx) | Uses shared scalable text; retains existing behavior and uses paired primary foregrounds. |
| Modified | [mobile/src/screens/event/RateEventScreen.tsx](../mobile/src/screens/event/RateEventScreen.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/screens/event/SearchScreen.tsx](../mobile/src/screens/event/SearchScreen.tsx) | Shared text/input controls and motion-aware results scrolling. |
| Modified | [mobile/src/screens/event/SurprisePlanScreen.tsx](../mobile/src/screens/event/SurprisePlanScreen.tsx) | Accessible calendar and readable date selections. |
| Modified | [mobile/src/screens/event/TicketsScreen.tsx](../mobile/src/screens/event/TicketsScreen.tsx) | Uses shared scalable text; retains existing behavior. |
| Modified | [mobile/src/screens/host/CreateEventScreen.tsx](../mobile/src/screens/host/CreateEventScreen.tsx) | Named required fields, hints, scalable inputs and visible/flexible controls. |
| Modified | [mobile/src/screens/host/CreateStoreScreen.tsx](../mobile/src/screens/host/CreateStoreScreen.tsx) | Accessible field hints, scalable inputs, visible borders and motion-aware saving overlay. |
| Modified | [mobile/src/screens/host/EditEventScreen.tsx](../mobile/src/screens/host/EditEventScreen.tsx) | Named fields, hints, scalable inputs and visible/flexible controls. |
| Modified | [mobile/src/screens/host/EventHostDetailsScreen.tsx](../mobile/src/screens/host/EventHostDetailsScreen.tsx) | Named host actions, scalable labels and semantic foregrounds. |
| Modified | [mobile/src/screens/host/EventHostScreen.tsx](../mobile/src/screens/host/EventHostScreen.tsx) | Scalable labels and semantic foregrounds on primary controls. |
| Modified | [mobile/src/screens/host/StoreDetailsScreen.tsx](../mobile/src/screens/host/StoreDetailsScreen.tsx) | Uses shared scalable text; retains existing behavior with resolved error colors. |
| Modified | [mobile/src/screens/settings/AboutScreen.tsx](../mobile/src/screens/settings/AboutScreen.tsx) | Usable Back action and explicit unavailable legal-link states. |
| Created | [mobile/src/screens/settings/AccessibilityScreen.tsx](../mobile/src/screens/settings/AccessibilityScreen.tsx) | Reusable signup/Settings controls, live preview, local save/retry and reset. |
| Modified | [mobile/src/screens/settings/AccountMaskedInput.tsx](../mobile/src/screens/settings/AccountMaskedInput.tsx) | Uses shared scalable text and inputs; retains existing behavior. |
| Modified | [mobile/src/screens/settings/AccountScreen.tsx](../mobile/src/screens/settings/AccountScreen.tsx) | Scalable fields, theme-aware errors, error hints and visible control bounds. |
| Modified | [mobile/src/screens/settings/BookingHistoryDetailsScreen.tsx](../mobile/src/screens/settings/BookingHistoryDetailsScreen.tsx) | Uses shared scalable text; retains existing behavior with resolved error colors. |
| Modified | [mobile/src/screens/settings/BookingHistoryScreen.tsx](../mobile/src/screens/settings/BookingHistoryScreen.tsx) | Uses shared scalable text; retains existing behavior with resolved error colors. |
| Modified | [mobile/src/screens/settings/DisplayScreen.tsx](../mobile/src/screens/settings/DisplayScreen.tsx) | Resolved high-contrast palette in system mode, scalable text and radio semantics. |
| Modified | [mobile/src/screens/settings/NotificationsScreen.tsx](../mobile/src/screens/settings/NotificationsScreen.tsx) | Uses shared scalable text and inputs; retains existing behavior with resolved error colors. |
| Modified | [mobile/src/screens/settings/PreferencesScreen.tsx](../mobile/src/screens/settings/PreferencesScreen.tsx) | Uses shared scalable text and inputs; retains existing behavior with resolved error colors. |
| Modified | [mobile/src/screens/settings/PublicProfileScreen.tsx](../mobile/src/screens/settings/PublicProfileScreen.tsx) | Uses resolved semantic success color for profile metrics. |
| Modified | [mobile/src/screens/settings/SecurityScreen.tsx](../mobile/src/screens/settings/SecurityScreen.tsx) | Scalable password inputs, adaptable visibility controls, error hints and motion-aware modals. |
| Modified | [mobile/src/screens/settings/SettingsScreen.tsx](../mobile/src/screens/settings/SettingsScreen.tsx) | Accessibility entry, named settings navigation and readable badges/logout. |
| Modified | [mobile/src/screens/settings/UserProfileScreen.tsx](../mobile/src/screens/settings/UserProfileScreen.tsx) | Uses shared scalable text and reduced-motion overlays; retains existing behavior and uses paired primary foregrounds with resolved error colors. |
| Created | [mobile/src/utils/accessibilityFocus.ts](../mobile/src/utils/accessibilityFocus.ts) | Safe native screen-reader focus helper used after layout/modal presentation. |

Created documentation: this file. No backend files, package dependencies, or database records were changed.
