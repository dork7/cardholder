# Fix the Android launch crash after the dependency update

- **Cause:** #204 (`npm audit fix`) moved `expo` to 58.0.26 and `expo-modules-core` to 58.1.0 in the lockfile, but left `expo-sqlite` at 58.0.13 and other Expo packages behind. The old `expo-sqlite` native code called a core method that no longer exists (`NoSuchMethodError`), so the app stopped at launch with "Cannot find native module 'ExpoSQLite'". Jest does not load Android native code, so it did not catch this.
- **Fix:** every Expo package is locked to the version bundled with Expo 58.0.26 (`expo/bundledNativeModules.json`), including `expo-sqlite` 58.0.18. `react-native` 0.88.1, `react-native-screens` 4.30.1 and `react-native-safe-area-context` 5.11.1 move with them.
- `expo-file-system`, `@expo/metro-runtime` and `jest-expo` had run ahead of that list in #204 and went back to 58.0.14, 58.0.17 and 58.0.15.
- `react-native-view-shot` stays at 6.2.1. Expo suggests 6.1.1, but the app has used 6.2.1 since #99 and it is not an Expo package.

## Checking versions

`npx expo install --check` asks Expo's server for the newest SDK 58 list, which now expects Expo 58.1.5 and core 58.2. For the list that matches the installed Expo, run `EXPO_OFFLINE=1 npx expo install --check`; it now reports only `react-native-view-shot`. After any change to Expo packages, start an Android build before merging.

## Verification

- `npm run typecheck` passed. Full Jest suite passed: 1,277 tests in 134 suites.
- `npm audit`: no advisory came back. The same advisories are reported on main (fe215d9) and here; the total is 30, 24 moderate and 6 high.
- Debug and release APKs (arm64) were built and run on an Android 15 AOSP emulator. The release APK was signed with the debug key, not published, and run without Metro. In both, from a fresh install: the app opened to Home, a document was added from a photo and opened, and after a force-stop and relaunch it opened again. Logcat had no fatal exception or `ExpoSQLite` error.

| | Home after relaunch | Document reopened |
| --- | --- | --- |
| Debug | ![Debug home](assets/2026-12-24-launch-crash/debug-home.png) | ![Debug document](assets/2026-12-24-launch-crash/debug-reopened.png) |
| Release | ![Release home](assets/2026-12-24-launch-crash/release-home.png) | ![Release document](assets/2026-12-24-launch-crash/release-reopened.png) |
