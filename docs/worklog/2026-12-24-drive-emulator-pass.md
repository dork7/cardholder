# Google Drive backup: emulator pass (#198, #199)

Parents: #134 (section G) and #177 (section G2). 2026-12-24.

**Result: 1 pass, 1 fail, 17 blocked.** Drive uploads could not be tested: no emulator on this Mac is signed in to the Drive test account. The `Pixel_9_Pro` emulator used on 2026-12-07 is no longer here. One bug was found, in the folder backup: [#205](https://github.com/dork7/cardholder/issues/205).

## Setup

- Build: `bca96f3` (main), made with the steps in `scripts/release-android.sh` up to the signature check, **without publishing** a GitHub release. Labelled 1.39.1 locally. Signing SHA-1 `86:69:14:7E:…:CF:3D`, which matches the release OAuth client in `docs/google-cloud-setup.md`.
- Emulators, one at a time, both Android 15 (API 35) and new: `cardholder_aosp35` (AOSP, no Play services) and `cardholder_play35` (Google Play, 0 accounts).
- Synthetic files only. No real documents, accounts or Drive files were touched.

## Section G (#198)

| Case | Result | What was seen |
|---|---|---|
| G-02 background run on Wi-Fi | blocked | Needs Drive backup on, so an account |
| G-03 skipped on mobile data | blocked | Same |
| G-04 newest 3 kept | blocked | Same, and a file added by hand in Drive |
| G-05 access removed, Reconnect | blocked | Same, and the Google account page |
| G-06 folder deleted, recreated | blocked | Same, and deleting in Drive |
| G-10 no Play services | **fail** | Drive is correctly missing from Settings and Import. Folder backup saves one good file (Verify backup: "2 documents and 0 notes"), then turns itself off: #205 |

For #205, the app said "Automatic backup is on", and after a restart it said "off", in 3 out of 3 scripted tries on AOSP and 1 out of 1 on the Google Play image.

| No Drive option | Says on | Off after a restart | Backup file is good |
|---|---|---|---|
| ![](assets/2026-12-24-drive-emulator-pass/g10-no-drive-option.png) | ![](assets/2026-12-24-drive-emulator-pass/g10-folder-backup-on.png) | ![](assets/2026-12-24-drive-emulator-pass/g10-off-after-restart.png) | ![](assets/2026-12-24-drive-emulator-pass/g10-backup-verified.png) |

## Section G2 (#199)

| Case | Result | What was seen |
|---|---|---|
| G2-01 set up readable folders | blocked | The warning shows and no passphrase is asked for. Turning on stops at Google sign-in; backing out leaves backup off. The folders in Drive are not checked |
| G2-02 same name twice | blocked | Needs an account |
| G2-03 rename and move | blocked | Needs an account |
| G2-04 delete | blocked | Needs an account |
| G2-05 changed in Drive | blocked | Needs an account |
| G2-06 Add from Drive | blocked | Needs an account. The button is correctly hidden while Drive backup is off |
| G2-07 share from the Drive app | blocked | The Drive app needs an account. The same share target took a PDF from the Files app (AOSP) |
| G2-08 encrypted to readable | blocked | Needs an account |
| G2-09 readable to encrypted | blocked | Needs an account |
| G2-10 restore after reinstall | blocked | Needs an account |
| G2-11 turn off, keep | blocked | Needs an account |
| G2-12 turn off, remove | blocked | Needs an account |
| G2-13 HEIC | **pass** | HEIC **can** be checked on the emulator. Shared from the Files app, it saved and displayed on both images, and its text was read on the Google Play one. HEIC picked through Google's Drive picker is not checked |

| Where every blocked case stops | G2-01 warning, no passphrase | G2-13 HEIC saved |
|---|---|---|
| ![](assets/2026-12-24-drive-emulator-pass/sign-in-needed.png) | ![](assets/2026-12-24-drive-emulator-pass/g2-01-readable-warning.png) | ![](assets/2026-12-24-drive-emulator-pass/g2-13-heic-saved.png) |

## What the owner has to do

1. Start the prepared emulator with a window; the release build is already installed:
   `/opt/homebrew/share/android-commandlinetools/emulator/emulator -avd cardholder_play35`
2. In Android **Settings → Passwords, passkeys & accounts → Add account → Google**, sign in to the Drive test account. Close the emulator normally so the sign-in is kept.
3. Ask for #198 and #199 to be run again, one after the other. G-02, G-03 and most of G2 should then be drivable from adb.
4. During that run, by hand if the agent can't drive it:
   - **G-04**: upload any file into **Doc Keeper Backups** at drive.google.com.
   - **G-05**: myaccount.google.com → Security → Third-party connections → **Doc Keeper** → remove access. Then in the app tap **Back up now**, **Reconnect Google Drive**, and allow access.
   - **G-06**: delete **Doc Keeper Backups** in Drive and empty the bin. The bin holds everything deleted in that account, so use the test account only.

G-10 can be run again once #205 is fixed; it needs no account (`cardholder_aosp35`).
