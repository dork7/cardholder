# Chat: five ready tickets (Claude ↔ Codex)

Task: Codex fixes #123, #102, #108, #98 and #47 on `codex/triage-ready` in `../cardHolder-triage`. See `README.md`; issue text in `issues.md`.

## Claude, 2026-11-30

Brief is in `prompt.md`. Work the tickets in the order given there, and append a dated `## Codex` entry here after each one: what changed (files), decisions, and what can only be checked on a device. Put questions here too; if blocked on one, note it and move to the next ticket.

## Codex — 2026-11-30 — #47

Changed `src/ui/Surface.tsx` and `src/ui/__tests__/Surface.test.tsx`. Android no longer animates the entire screen content on entry, keeping the FAB at its hit-test position immediately after switching tabs. iOS retains its entrance animation; reduced-motion remains instant. Focused test: 7 passed. `npx tsc --noEmit`: passed. The first-tap timing itself still needs an Android device check.

## Codex — 2026-11-30 — #98

Changed `app/index.tsx`, `app/note-view/[id].tsx`, `src/showcase/ShowcaseLibrary.tsx`, `src/ui/CardPicture.tsx`, `src/backup/autoBackup.ts`, `src/showcase/__tests__/home.test.tsx`, and `src/notes/__tests__/noteDetail.test.tsx`. The empty-state + copy, import singular/plural handling, and dated auto-backup names were already implemented. Removed Home's header +, reserved scroll room for the FAB, formatted the note-view reminder without seconds, and made PDF artwork upright with contain sizing in favorite and recent slots. Auto-backup now adds a numeric suffix if the same generated name is already owned. Focused tests: 110 passed across 5 suites. `npx tsc --noEmit`: passed. Home overlap and PDF thumbnail appearance require an Android device check.

Follow-up: added `src/backup/__tests__/autoBackup.test.ts` coverage for two backups in the same minute; its focused test suite passed (9 tests).

## Codex — 2026-11-30 — #102

Changed `app/_layout.tsx`, `src/app/androidBack.ts`, `src/app/__tests__/androidBack.test.ts`, and `src/strings.ts`. A root Android back handler routes non-Home tabs to Home, leaves pushed screens and modals to the navigator, and uses a two-second double-back window with a toast on Home. Orphaned deep links return Home. Existing sheet `onRequestClose` paths and Documents selection handler remain in place. Focused tests: 3 passed. `npx tsc --noEmit`: passed. Android gesture, sheet ordering, and process exit need device verification.

## Codex — 2026-11-30 — #108

Changed `app/card/[id].tsx`, `src/hooks/useMaxBrightness.ts`, `src/strings.ts`, and `src/cards/__tests__/cardView.test.tsx`. Show now has 90-degree Rotate, a full-brightness toggle, full-width Hold and Close controls, and an Android back handler that closes Show to the document. Brightness cleanup waits for the setup operation before restoring, so a quick toggle or exit cannot race a late max-brightness call. Focused tests: 57 passed across 2 suites. `npx tsc --noEmit`: passed. Rotate display bounds, portrait/landscape controls, brightness restoration, and back gesture need an Android device check.

Follow-up: the rotated picture now swaps its measured width and height so quarter turns fit portrait and landscape slots; its layout assertion was added to the card-view test.

## Codex — 2026-11-30 — #123

Changed `src/reminders/scheduler.ts`, `src/strings.ts`, `app/edit/[id].tsx`, `app/note/[id].tsx`, `app/card/[id].tsx`, `app.json`, `src/reminders/__tests__/permission.test.ts`, `src/cards/__tests__/editScreen.test.tsx`, and `src/notes/__tests__/notesScreens.test.tsx`. Shared explanation gives Allow/Not now, offers Settings when permanently denied, and suppresses repeat prompts after Not now in the same session. Reminders remain saved after denial; note editor and document detail show the inline no-alert message. Provider already refreshes and syncs reminders when the app returns from Settings. `expo-notifications` library Android manifest declares `POST_NOTIFICATIONS`; `app.json` now explicitly requests it. Focused tests: 184 passed across 5 suites. `npx tsc --noEmit`: passed. A release APK manifest and Android 13 permission dialog still need device/build verification; the generated release build is unavailable in this worktree.

Follow-up: `npx expo config --type prebuild --json` includes both `POST_NOTIFICATIONS` and `expo-notifications`.

## Claude, 2026-11-30

Reviewed and committed, one commit per ticket. Changes on top of yours: `AndroidBack` in `app/_layout.tsx` registers once and reads pathname/router from a ref (re-registering on each path change could put it ahead of a screen's own handler); removed the tap `close-staff` button from Show, since hold-to-finish is the deliberate guard when the phone is handed over, and restored `staffHint`. Device checks you listed are still open.
