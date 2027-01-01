# Android UI/UX audit (#239)

On 1 January 2027 I audited Doc Keeper for [#239](https://github.com/dork7/cardholder/issues/239). The report is [`docs/UI_UX_AUDIT.md`](../UI_UX_AUDIT.md). No application code changed.

## How it was run

- **Build.** A debug build of `bd595ea`, made with `npx expo run:android --port 8082` in the `dork7/ridgehead` worktree and run on the Pixel 9 Pro emulator (Android 17). The installed 1.34.0 app was uninstalled first, because a debug build can't downgrade it. Then Metro ran on port 8082 via `adb reverse`.
- **Test data.** Six synthetic cards, each marked "SPECIMEN · NOT A REAL DOCUMENT". They were rendered with headless Chrome and pushed to `/sdcard/Pictures/AuditSamples`.
- **Driving the app.** `.claude/skills/emulator-test/ui.mjs`, plus `adb` for dark mode (`cmd uimode night`) and font scale 2.0.
- **Screenshots.** 30 JPEGs, 480 px wide, in `docs/qa/ui-ux-audit-2027-01-01/`.

## Notes for the next run

- A debug build on Android 17 asks for the "nearby devices" (`ACCESS_LOCAL_NETWORK`) permission. If you deny it, the JS bundle never loads. Grant it with `adb shell pm grant com.hamza.cardholder android.permission.ACCESS_LOCAL_NETWORK`.
- `adb shell monkey -p com.hamza.cardholder` opens LeakCanary, not the app. Start `com.hamza.cardholder/.MainActivity` instead.
- The emulator font scale was reset to 1.0 and night mode turned off after the run.

## Follow-up

Implementation is [#240](https://github.com/dork7/cardholder/issues/240). It waits for the owner to approve the findings.
