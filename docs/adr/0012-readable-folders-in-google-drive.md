# Google Drive backup can make readable folders

_Supersedes part of [ADR-0010](0010-automatic-backup-to-the-users-own-google-drive.md): the backup in Drive no longer has to be an encrypted file. Everything else in ADR-0010 (the `drive.file` scope, the visible **Doc Keeper Backups** folder, schedule, Wi-Fi rule, overdue warning, keep-or-remove when turning off) still applies to both kinds._

When setting up Google Drive backup, the user chooses the **kind of backup**: an **Encrypted file** (the default, unchanged from ADR-0010) or **Readable folders**. Readable folders copy documents and notes into Drive as ordinary files the user can open there. They are not encrypted, so Google and anyone who can get into the Google account can read them. The setup screen and the enabled screen say so in those words. The choice is the user's. Existing setups with no recorded kind keep running as encrypted, and nobody is moved over automatically. The user can switch kinds in Settings: the new kind is built in Drive first, and only after it succeeds is the old one deleted (encrypted files) or moved to Drive's trash (readable folders). If the switch fails, the previous kind stays in force.

## The mirror layout

```
Doc Keeper Backups/
  <Space>/                 every built-in and custom Space, even when empty
    <Document>/            front.jpg, back.jpg (photo) · <Document>.pdf (PDF) · front.jpg, photo.jpg (profile)
      details.json         the document's backup entry, its Person and its Space, so restore can rebuild it
    Notes/<title>.md       YAML front matter, then the note text
```

Names lose `/ \ :` and control characters and are cut to the app's limits. Clashes get ` (2)`, ` (3)`. Runs are incremental: unchanged documents are not uploaded again, and renames and Space moves are followed by renaming or moving in Drive. Restore after reinstall can read either kind.

## The app is the source of truth

Only what the app made is recorded and touched. On each run, a mirrored file or folder that was edited, renamed, moved, trashed or deleted in Drive is put back from the app; a deleted document, Space or top folder is rebuilt, and items moved out of a deleted folder are moved back rather than uploaded again. Nothing done in Drive ever changes or deletes anything in the app. Files the user adds to these folders are left alone. A document in Recently deleted keeps its Drive copy until it is erased.

## Staying on `drive.file`

Reading files the app did not create would need `drive` or `drive.readonly`. Those are restricted scopes: Google's [Workspace API user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) and [restricted-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) require a yearly CASA security assessment, which a free app with no server cannot justify. The app stays on `drive.file`, which covers files it created and files the user picks for it.

## Bringing files from Drive into the app

`drive.file` documents files the user picks, but not whether picking a folder grants access to files added to it later. We tested it on 2026-12-12 (#179, [worklog](../worklog/2026-12-12-drive-picker-folder-access.md)). With Doc Keeper's release OAuth client and only `drive.file`, the Android Google Picker returned the app-made **Doc Keeper Backups** folder. PDFs uploaded afterwards from the Drive app, directly into it and into a subfolder, were missing from folder listings, and downloading them by ID returned 404. A silently refreshed token gave the same result.

So files added in Drive are **not** picked up automatically (#185 closed as won't do). Imports are explicit instead (#186): **Add from Drive** opens Google's picker for one or more files, and Doc Keeper is an Android share target, so a file can be shared in from the Drive app or any other app. The user chooses the Space. A PDF becomes a PDF document, and a JPG, PNG or HEIC becomes a photo document with that image as its front. Other types, and PDFs over the app's 10 MB limit, are refused with the reason. The original file in Drive is left as it is. The imported document is mirrored on the next run like any other.

## Consequences

- "Nothing leaves your phone" no longer holds for users who choose readable folders. The privacy policy, the in-app privacy text and the glossary say so.
- ADR-0005's exception for background uploads covers both kinds of backup.
- No two-way sync: edits made in Drive to mirrored documents are undone on the next run, not applied to the app.
- Readable mode is Android-only, like Drive backup. It is not offered for the local folder backup or the `.cardholder` export.
