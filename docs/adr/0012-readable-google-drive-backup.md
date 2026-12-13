# Readable Google Drive backup is an explicit choice

Doc Keeper offers **Encrypted file** (ADR-0010) and **Readable folders** for Android Google Drive backup. Existing setups without a saved mode remain encrypted. Choosing Readable folders requires a warning: the app copies documents and notes into ordinary, unencrypted Drive files that Google and anyone with access to the Google account can open. The library on the phone remains encrypted with its device key; no backup or passphrase goes to the developer.

The readable backup mirrors the app's Spaces under **Doc Keeper Backups**:

```text
Doc Keeper Backups/
  Travel/
    Passport/
      front.jpg
      back.jpg
      details.json
    Contract/
      Contract.pdf
      details.json
    Notes/
      Visa checklist.md
```

A profile can also have `photo.jpg`. `details.json` contains document details, text, and relationships needed for restore; note Markdown includes its metadata. Runs upload changes, follow names and Space moves, and restore files edited or removed in Drive from the app's copy. A document stays mirrored while in Recently deleted; after it leaves, the recorded Drive folder goes to trash. The app is the source of truth: changing or deleting a mirrored file in Drive does not change the document on the phone. Switching modes creates the new backup before removing the previous mode's recorded files or tree. The schedule, network preference, and overdue warning apply to both modes.

Keep the `drive.file` scope. Google's broader Drive scopes are restricted, and its Workspace policy does not approve backing up an app's own content as a reason to request them; using them would also require a yearly CASA assessment. Step 0 (#179) tested whether selecting the app-created backup folder in Google's Android picker grants access to PDFs later uploaded into it. On a Google Play Android emulator using the registered release OAuth client, Play services Auth 22.0.0, and `drive.file`, the request used `CONSENT`, `setOptOutIncludingGrantedScopes(true)`, `PICKER_OAUTH_TRIGGER=true`, `PICKER_ALLOW_FOLDER_SELECTION=true`, and `PICKER_FILE_IDS` set to the backup folder ID. The picker returned that folder ID. A PDF later added directly inside it and another in an app-created subfolder were absent from their parent listings (HTTP 200), and downloads by known ID returned HTTP 404, both before and after a distinct silent token refresh. Folder selection therefore does not support automatic pickup. Explicit **Add from Drive** selection and Android sharing are the chosen import route (#186); imported files are copied into the app and then mirrored, leaving the originals alone. This import route is separate work, not part of the readable mirror described here.
