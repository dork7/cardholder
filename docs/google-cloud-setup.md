# Google Cloud setup for Drive backup

The Google side of [ADR-0010](adr/0010-automatic-backup-to-the-users-own-google-drive.md). Set up on 2026-12-03 (#126, #165). No secrets live here: Android OAuth clients have no client secret, and Play services picks the client by package name and signing certificate, so the app has no client ID either.

## Project

| | |
|---|---|
| Project | Doc Keeper |
| Project ID | `doc-keeper-516521` |
| Owner | the developer's personal Google account (the support and contact email on the consent screen) |
| Console | https://console.cloud.google.com/auth/overview?project=doc-keeper-516521 |
| API enabled | Google Drive API (`drive.googleapis.com`) |

## Consent screen (Google Auth Platform)

| | |
|---|---|
| App name | Doc Keeper |
| User type | External |
| Publishing status | **In production** (in Testing, grants expire after 7 days and scheduled backups stop) |
| Home page | https://dork7.github.io/cardholder/ |
| Privacy policy | https://dork7.github.io/cardholder/privacy.html |
| Authorized domain | `dork7.github.io` |
| Scopes | `https://www.googleapis.com/auth/drive.file` only (non-sensitive) |
| Logo | none. Uploading one makes Google require brand verification before it shows. |
| Verification | not required: non-sensitive scope, no logo |

## Android OAuth clients

Package `com.hamza.cardholder` for both.

| Client | Client ID | SHA-1 | Keystore |
|---|---|---|---|
| Doc Keeper Android (debug) | `282425611958-lpkmo0hd3f5gqr0f0ril5bf5pnf0or5s.apps.googleusercontent.com` | `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` | `android/app/debug.keystore` (`androiddebugkey`) |
| Doc Keeper Android (release) | `282425611958-l6it717plohg0mm9t49aeiiiib4tjje0.apps.googleusercontent.com` | `86:69:14:7E:C1:77:12:C3:6B:64:2A:F3:EA:99:09:84:90:98:CF:3D` | `~/.cardholder-signing/release.jks` (used by `scripts/release-android.sh`) |

Read a fingerprint again with `keytool -list -v -keystore <file>`. The app ships as an APK on GitHub Releases, not through Google Play, so there is no Play App Signing key. If the app ever moves to Play with Play App Signing, add a third Android client with the **App signing key** SHA-1 from Play Console → Setup → App integrity.

## When something changes

- **New signing key** (lost keystore, CI key): add an Android client with its SHA-1. Without one, authorisation fails with `DEVELOPER_ERROR`.
- **New scope**: anything beyond `drive.file` is sensitive or restricted and needs Google verification first.
- **New domain for the privacy policy**: add it under Branding → Authorized domains.
