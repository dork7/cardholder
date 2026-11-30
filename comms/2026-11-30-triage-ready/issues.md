# #123 Ask for notification permission (Android 13+) wherever a reminder is set, with a clear explanation

On Android 13+ the app must ask for `POST_NOTIFICATIONS` at runtime. Today reminders can be set without the app ever asking, so they silently never fire.

**What I found in the code**
- `requestReminderPermissionOnce()` exists in `src/reminders/scheduler.ts`, but nothing outside its tests calls it.
- `syncReminders()` quietly returns when permission is not granted, so the user gets no reminder and no explanation.
- `POST_NOTIFICATIONS` is not declared in `android/app/src/main/AndroidManifest.xml` or `app.json`; confirm the `expo-notifications` plugin adds it to the built manifest, and declare it explicitly if not.

**Behaviour wanted**
- **Card expiry:** when the user sets an expiry date on any card and notification permission is not granted, first show a short explanation: "Doc Keeper needs notification permission to remind you before this expires." with **Allow** and **Not now**. Allow triggers the system prompt.
- **Everywhere else a reminder is created** (note reminders, profile or person dates, any future reminder): same check, same explanation, same system prompt. One shared helper, so no screen asks differently.
- If the user taps **Not now** or denies, keep the reminder saved and show a quiet inline note that it won't alert until notifications are allowed.
- If permission is permanently denied (system will not ask again), the explanation offers **Open settings** instead of Allow.
- Do not ask at launch, and do not ask again in the same session after a **Not now**.
- When permission is granted later (from Settings or the prompt), run `syncReminders()` so existing reminders get scheduled.
- Android 12 and below, and iOS, keep working through the same helper (no extra prompt where the OS grants it by default).

**Done when**
- On Android 13+, setting a card expiry or a note reminder without permission shows the explanation, then the system prompt; existing reminders schedule after granting; denial and permanent denial both show a clear message; tests cover granted, denied, permanently denied and not-now paths; the manifest permission is verified in a release build.

---

# #102 Android back: go back instead of exiting, double back to exit

## Problem

Pressing back (button or gesture) on Android can exit the app, even from deep inside a flow or from a tab other than Home.

## Wanted

- Back goes to the previous screen or closes the open sheet/modal; it never exits the app while there is somewhere to go back to.
- On the root screen, the first back shows a short hint ("Press back again to exit"); a second back within about 2 seconds exits.
- Applies to all tabs. A tab other than Home goes back to Home first.

## Acceptance criteria

- [ ] Back inside any pushed screen, sheet or modal never exits the app
- [ ] On the root screen, a single back does not exit and shows the hint
- [ ] Double back within the window exits; after the window, one back shows the hint again
- [ ] Back from a non-Home tab returns to Home before the exit rule applies
- [ ] Test at the navigation/back-handler seam

---

# #108 Full-screen document: rotate, brightness toggle, back closes, full-width buttons

## Wanted

In the full-screen (Show) view of a document:

- A **Rotate** button that turns the document 90 degrees at a time.
- A **Full brightness on/off** button (today brightness is maxed automatically; let the user toggle it, and restore the previous brightness on off and on exit).
- **Back gesture/button closes the document.** Pressing back twice also closes it (so a second back never lands somewhere unexpected: the first back may leave a zoom or rotation, the second always closes).
- The **hold** and **close** controls use the full width of the screen so they are easy to hit.

## Acceptance criteria

- [ ] Rotate button, with the rotation kept while the view is open
- [ ] Brightness toggle that restores the previous level when turned off or on exit
- [ ] Back closes the view; a second back is safe and closes it if still open
- [ ] Hold and Close buttons span the full width
- [ ] Works in portrait and landscape (see #95)
- [ ] Screen tests; device check on Android

Related: #30, #95.

---

# #98 Polish from the 2026-11-22 e2e run: copy and layout nits

Small issues from the 2026-11-22 emulator e2e run. Each one is independent. Split any out if it grows.

**Copy**
- [ ] Documents empty state says "Tap **Add image** to add a photo or PDF…", but there's no Add image control, only the + FAB (`src/strings.ts:95`). (E-02)
- [ ] Import merge: "Skipped 2 documents and **1 notes**…" needs pluralising. (B-07)
- [ ] Note reminder label shows seconds: "Reminder: 11/22/2026, 9:25:**00** PM". (N-06)
- [ ] Auto backup file is named `DocKeeper-auto-1795358936110.cardholder` (a raw ms timestamp) instead of a dated name like the manual `DocKeeper-backup-2026-11-22.cardholder`. (B-09)

**Layout**
- [ ] Home: the FAB overlaps the third Space card's title. Home also has two identical "+" buttons (header and FAB). (E-02)
- [ ] Pinned / favorite PDF cards render the page rotated 90°, and the Recently-visited PDF thumbnail is an unreadable strip. (H-14, H-18)
- [ ] Document detail: the Document/Details switch is half-covered by the sticky footer until you scroll. (D-01)
- [ ] Note editor: "Set reminder" sits below the fold under Cancel, so it's easy to miss. (N-06)

**Behaviour**
- [ ] The sort chip still reads "Sort: Added" while the "Expiring soon" filter hides most documents, with no sign a filter is on. (H-05)
- [ ] The pinned section on Documents ignores the active tag filter. (H-14)
- [ ] `edit/new` (also used by the Add document quick action) at 10/10 lets you pick a photo and fill the form, and only shows the paywall on save. The FAB path blocks up front. (P-03)
- [ ] Import accepts any file and only says "That file isn't a Doc Keeper backup." after a passphrase is typed. (B-05)
- [ ] Undo after a 2-document batch delete lasts only 5 s (`src/app/undo.ts:4`). Consider longer. (H-17)
- [ ] Dev console error after Import → Replace: "The action 'POP_TO_TOP' was not handled by any navigator" (`app/import.tsx:87` `router.dismissAll()` with nothing to pop). (B-08)
- [ ] The debug build asks for "nearby devices" (ACCESS_LOCAL_NETWORK) on first launch. Check that release builds don't. (E-01)

---

# #47 The + button often ignores the first tap after switching tabs

Found while testing v1.21.0 on the Android emulator. Seen three times, on Documents (Add image) and Notes (Write a note).

Switch to a tab and tap the floating **+** straight away: nothing happens. A second tap works. Once the first tap went into the search field behind instead.

Likely cause: the screen's entrance animation (`Screen` in `src/ui/Surface.tsx` fades and rises the content in) — the button may not take touches, or isn't where it's drawn, until the animation ends.

## Done when
- The first tap on + right after switching tabs opens the add flow.

---

