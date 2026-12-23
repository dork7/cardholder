# Automatic backup to the user's own Google Drive

_Partly superseded by [ADR-0012](0012-readable-folders-in-google-drive.md): the user can choose readable folders instead of an encrypted file. The rest of this decision applies to both._

Doc Keeper may upload a backup in the background after the user turns on Google Drive backup on Android. For the Encrypted file choice, the phone encrypts the existing `.cardholder` format with a user-chosen passphrase of at least 12 characters before upload. For the Readable folders choice, files in Drive are not encrypted; see ADR-0012. Neither kind of backup nor the passphrase goes to the developer's systems.

Use Google Play services authorization with the `drive.file` scope. Backups live in a visible **Doc Keeper Backups** folder in the user's Drive. Uploads use Wi-Fi by default. Encrypted file mode retains this setup's latest three successful backups; Readable folders mode maintains one folder tree. Seven days without a successful upload triggers a warning. Users can turn the feature off and choose whether to keep or remove the backup files or folders this setup created.

Before shipping, configure the OAuth consent screen with the public privacy policy, enable the Drive API, and register Android OAuth clients for the debug and release signing certificates. Verify interactive authorization, scheduled backup and restore after reinstall on devices.
