# Android Drive picker folder access

[Issue #179](https://github.com/dork7/cardholder/issues/179) · 2026-12-12

**Result: no.** Selecting a folder in the Android Google Picker did not grant Doc Keeper access to either PDF uploaded afterwards, including after a silent token refresh.

## Setup and steps

1. On the Google Play emulator, use a temporary probe with Doc Keeper's Android package and registered release signing certificate. Use the signed-in Google account and Play services Auth 22.0.0. Request only `https://www.googleapis.com/auth/drive.file`.
2. With the app's token, create an isolated test wrapper containing `Doc Keeper Backups/Nested/`. In the native `AuthorizationRequest`, set `setOptOutIncludingGrantedScopes(true)`, prompt `CONSENT`, `PICKER_OAUTH_TRIGGER=true`, `PICKER_ALLOW_FOLDER_SELECTION=true`, and `PICKER_FILE_IDS` to the ID of `Doc Keeper Backups`. Use the system Picker launched by Play services. [Google's Android Picker setup](https://developers.google.com/workspace/drive/picker/guides/desktop-mobile-picker#use_the_google_picker_with_android_apps)
3. In Picker, select **Allow access**, long-press **Doc Keeper Backups**, and tap **Insert**. Confirm that the callback's `picked_file_ids` contains that folder's ID and the token reports exactly `drive.file`.
4. After completing the pick, upload `179-direct.pdf` to **Doc Keeper Backups** and `179-nested.pdf` to **Nested** in the Google Drive app. Confirm both uploads in Drive. Use **Copy link** to obtain each file ID. Leave sharing unchanged and do not pick either PDF.
5. With Doc Keeper's Picker token, call Drive v3 `files.list` using each parent folder ID and `trashed = false`. Call `files.get` with `alt=media` and each known PDF ID.
6. Clear the Picker token from the Play services cache. Request a distinct token silently using the same client and scope, with no Picker parameters. Repeat both calls for both files.

| PDF location | Picker token list | Picker token download | Refreshed token list | Refreshed token download |
|---|---|---|---|---|
| Direct child of the picked folder | HTTP 200, PDF absent | HTTP 404 | HTTP 200, PDF absent | HTTP 404 |
| Child of the app-created nested folder | HTTP 200, PDF absent | HTTP 404 | HTTP 200, PDF absent | HTTP 404 |

## Outcome

Proceed with [#186](https://github.com/dork7/cardholder/issues/186) for explicit imports and record the result in [#187](https://github.com/dork7/cardholder/issues/187). The experiment covers PDFs added after a folder pick under Doc Keeper's existing Android OAuth client.

Moved the isolated fixture to Drive trash, removed the two synthetic downloads from the emulator, and restored the emulator's original Doc Keeper 1.34.0 APK byte for byte.
