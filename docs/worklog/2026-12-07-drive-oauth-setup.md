# Drive backup: Google Cloud setup checked (#165, #126)

Checked the Google Cloud console in the owner's signed-in Firefox through `orca computer`. Nothing
needed changing. The setup from 2026-12-03 is recorded in `docs/google-cloud-setup.md`, which was
written then but never committed.

| Check | Result |
|---|---|
| Project `doc-keeper-516521` | exists |
| Google Drive API | enabled |
| Audience | External, **In production**, 0 / 100 user cap |
| Data access | only `.../auth/drive.file` (non-sensitive), no sensitive or restricted scopes |
| Android client (debug) | `com.hamza.cardholder`, SHA-1 `5E:8F:…:F6:25`, matches `android/app/debug.keystore` |
| Android client (release) | `com.hamza.cardholder`, SHA-1 `86:69:…:CF:3D`, matches `~/.cardholder-signing/release.jks` |

## Tests

- `npm run typecheck`: clean.
- `npx jest`: 118 suites, 1045 tests pass, including the Drive backup tests against `test/fakeDrive.ts`.
- `src/share/__tests__/sharedFiles.test.ts` failed at first. The local `node_modules/expo-share-intent`
  had an older copy of the patch without the `utils.js` hunk from `ac67e1f`, so `patch-package` could
  not apply the current patch. Reinstalling that package applied it. No code change: a fresh
  `npm ci` installs it correctly. A stale checkout must reinstall `expo-share-intent` before building,
  or the APK ships without the #88 fix.

## Not done

The device test (debug and release authorisation, upload, restore, turn off with Delete) is still
open. The Pixel_9_Pro emulator (Google Play image) has no Google account signed in, and signing in
needs the owner's password and 2FA. Once an account is on the emulator, run the Test section of
#165 and the checklist in #134.
