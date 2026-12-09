# Card Holder open-issue sweep, item 23

Task `task_2f1fe41e55b7`, dispatch `ctx_4a745e0eeb26`. Refresh the open issues and PRs, ship in-scope
software work on an isolated branch, and record the remaining decisions and human validation.

## Codex

I read all 13 open issues and their comments and labels, and checked the open and recent merged PRs
against `origin/main` at `2a75541`. The sweep started with zero open PRs and ended with one.

[PR #172](https://github.com/dork7/cardholder/pull/172) implements the Android logging work for
[#119](https://github.com/dork7/cardholder/issues/119), commit `a4b97ab`. Timber routes fixed native
OCR, PDF, camera, and contact-picker failure events to logcat in debug builds. Release builds keep
the most recent 32 warnings and errors for the existing on-device native crash report. Each event
contains its name and severity only. The PR is open, non-draft, and mergeable. Its worklog is
[`docs/worklog/2026-12-06-issue-119.md`](https://github.com/dork7/cardholder/blob/codex/119-android-breadcrumbs/docs/worklog/2026-12-06-issue-119.md).

Expo Android prebuild, Kotlin compilation in both variants for all five affected modules, and
`git diff --check` passed. No tests were added or run. The owner's main branch and worktree status
were unchanged. All 13 issues remain open.

| Issue | Remaining decision or validation |
| --- | --- |
| [#119](https://github.com/dork7/cardholder/issues/119), [#120](https://github.com/dork7/cardholder/issues/120) | Crashlytics and opt-in are decided. Decide whether the opt-in reporting path feeds from or replaces the existing crash-log module. The owner must provision or identify the Firebase Android app and its build configuration, arrange the store privacy declarations, and validate that a signed release crash arrives with readable mapping and symbols and contains no personal or document data. Connect the Timber events in that integration. |
| [#135](https://github.com/dork7/cardholder/issues/135) | Decide if search indexes the full card number or only the last four digits and whether bank and currency are entered as free text or chosen from lists. The ticket also leaves biometrics on reveal and timed clipboard copying optional. |
| [#122](https://github.com/dork7/cardholder/issues/122) | Confirm `expo-iap` and the number of tip tiers, product IDs and prices. The developer must complete the payments profile, bank and tax setup, upload an internal build, create the consumables, configure license testers, verify repeat purchases, and retire the old unlock after release. |
| [#110](https://github.com/dork7/cardholder/issues/110) | Identify the remaining screen to hide and how to reach it, or confirm this is only a rename of the legacy `gallery*` settings keys with saved preferences migrated. |
| [#125](https://github.com/dork7/cardholder/issues/125), [#126](https://github.com/dork7/cardholder/issues/126), [#165](https://github.com/dork7/cardholder/issues/165) | The Drive app code is merged in [#164](https://github.com/dork7/cardholder/pull/164). Verify the owner-side Drive API and production OAuth consent setup, including the `drive.file` scope and any brand verification. Confirm Android OAuth clients for both debug and release SHA-1s and the Play app-signing SHA-1 if applicable. Record setup status without secrets. Confirm consent, first upload, restore and turning off with Delete on debug and release builds. |
| [#134](https://github.com/dork7/cardholder/issues/134) | Cases G-01 through G-10 already landed in [#168](https://github.com/dork7/cardholder/pull/168). Run them with a signed release build on a signed-in Google Play emulator and one physical Android phone. Cover first upload, Wi-Fi versus mobile data, retention, revoked access, folder recreation, restore after reinstall, Keep and Delete, and the no-Play-services fallback. |
| [#116](https://github.com/dork7/cardholder/issues/116) | The release routine and thresholds already landed in [#169](https://github.com/dork7/cardholder/pull/169). The owner must confirm a Play track that feeds vitals, enable crash and ANR alerts in Play Console, and record the baseline after 28 days of the first production rollout. |
| [#55](https://github.com/dork7/cardholder/issues/55) | The normal-contrast blur fix already landed in [#167](https://github.com/dork7/cardholder/pull/167). Recheck the A-15 fixture and calibrate blur, glare, and cutoff warnings with good and bad photos on physical Android hardware, including holographic IDs. Record false positives and latency. |
| [#54](https://github.com/dork7/cardholder/issues/54) | All-page encrypted OCR shipped in v1.23.2. Verify later-page hits and OCR accuracy, memory use, and indexing time for representative multi-page PDFs on a physical Android device. |
| [#27](https://github.com/dork7/cardholder/issues/27) | Code shipped in v1.23.2. Device screenshot comparison in light and dark, contrast comparison and the Reduce Motion pass remain. |
