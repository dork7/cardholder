# The app never goes online on its own

_Amended by ADR-0010: after the user switches on Google Drive backup, the app uploads backups to the user's own Drive in the background: an encrypted file, or readable folders if the user chooses them (ADR-0012)._

There is no analytics, automatic crash reporting, ads, accounts or two-way sync. Besides the
background Drive uploads authorized by the user, network traffic happens when the user starts it:
the optional store tip flow, the Android update check and APK download, and Add from Drive.
The app's library remains usable without a network connection.

[ADR 0010](0010-automatic-backup-to-the-users-own-google-drive.md) records the exception for background uploads to the user's own Drive after they enable backup.

## Consequences

- Crashes and usage are invisible to us. Bugs come from user reports and real-device testing.
- A tip is consumed through the store and unlocks nothing. There is no on-device entitlement or
  receipt server. The store connects only while the user visits the optional tip screen.
- Any new feature that wants the network has to be started by the user, and has to be listed in
  `docs/design.md` next to the others.
- On Android, card reading uses ML Kit through Google Play services to keep the APK small. Play
  services (not the app) downloads the text model once, at install. Until it has, or on phones
  without Play services, cards get no suggestions. Reading itself stays on the phone.
