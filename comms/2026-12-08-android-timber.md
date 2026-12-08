# Task: Implement GitHub issue #119 — "Android: use Timber (structured logging) so logs become crash breadcrumbs"

Ticket: https://github.com/dork7/cardholder/issues/119
Slug: android-timber
Branch: dork7/android-timber (at origin/main)
Dispatch ID: ctx_f711795c9f2e
Task ID: task_4de4cb102c36

## Summary
Issue #119 was already implemented and merged to origin/main as commit 4ca5dfe "Record Android crash breadcrumbs through Timber (#119) (#172)" on 2026-12-06. This worktree/branch (dork7/android-timber) sits exactly at origin/main, so the implementation is present. This session audits it against every issue requirement, verifies it (tsc, Jest, Android debug build), and records the worklog + chat log per AGENTS.md.

Triage (issue comment by dork7): one native logger (Timber); release tree feeds the existing crash-log module; no Crashlytics/Firebase (#120 separate, needs ADR changes).

opencode: Started investigation. Confirmed branch state, read all native module files, confirmed only `modules/crash-log/.../NativeLog.kt` imports `android.util.Log` (for level constants only), and the four other native modules (card-ocr, card-pdf, photo-capture, profile-contact-picker) route via `expo.modules.crashlog.NativeLog.record(...)`. Java 17, Gradle and Android SDK ($HOME/Library/Android/sdk) are available for a debug build.
opencode: Verification — `npx tsc --noEmit` exit 0; `npx jest` 119 suites / 1062 tests passed; `npx expo prebuild --platform android --no-install` generated gitignored `android/`; `cd android && ./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a` BUILD SUCCESSFUL; `:crash-log:compileDebugKotlin --rerun-tasks` BUILD SUCCESSFUL (Timber module compiles from scratch). Temporary `:crash-log` wiring added to gitignored `android/settings.gradle` then reverted, so nothing generated is committed.
opencode: #119 requires no code change on this branch — it is already implemented and committed (4ca5dfe, on origin/main). Writing today's worklog (docs/worklog/2026-12-08-android-timber.md) and this chat log, then committing both on branch dork7/android-timber.
