# Restore from the readable Drive folder tree (#183)

Ticket: https://github.com/dork7/cardholder/issues/183 (parent spec #177). Branch `dork7/readable-drive-restore`,
based on `dork7/readable-drive-setup` (#180, not yet merged).

## What changed

- **`src/backup/drive/readableRestore.ts`** (new), the read side of `readableMirror.ts`:
  - `scanReadableTree(drive, rootId)`: lists `Doc Keeper Backups/<Space>/<Document>/` folders that hold a
    `details.json`, and `<Space>/Notes/*.md`. Returns `{ spaces, documents, notes }`, or null when there is nothing.
  - `readReadableTree(drive, tree, { renderCover, now })`: downloads each details.json and the files it names,
    rebuilds the BackupCard with `entryFromDetails`, and reads each note with `parseNoteMarkdown`. People come
    from details' `person`; custom Spaces from details' `space` and from the note's `space` line. Every item is
    first checked on its own with `parseSnapshot` (the backup parser). A broken, incomplete or duplicate item is
    skipped and named in `skipped: { documents, notes }`. The whole snapshot then goes through `parseSnapshot` again,
    and the screen applies it with the existing `findRestoreConflicts` / `applySnapshot`. Merge, replace and
    conflicts are unchanged.
  - PDFs: the cover picture isn't in Drive. `renderCover` (injected) draws the cover page again for the front and
    thumbnail. Without it, or if drawing fails, the PDF document is skipped and listed.
  - `parseNoteMarkdown(markdown)`: the inverse of `noteMarkdown`. It reads the front matter (JSON values, with a
    plain typed value read as text), drops the `# <title>` heading, and returns `{ note, space? }`. It accepts CRLF
    line endings and throws when there is no front matter.
- **`noteMarkdown(note, space)`** (`readableMirror.ts`, write side, the coordinator's decision): front matter has a
  `space` line in details.json's shape (`{id, name}` for built-ins, plus `color` for custom Spaces). Without it, a
  custom Space that has only notes couldn't be rebuilt. For older notes that have no `space` line, restore falls back
  to the Space folder: a Space known from a document in that folder, otherwise a built-in or known custom Space with
  that folder name, otherwise the default Space.
- **`createDriveRestore`**: added `listReadable()` and `readReadable(tree)`, and optional `renderCover` / `now` deps.
  `driveConnect.ts` passes the real `renderCover` from `src/images/pdf.ts` with a lazy `import()`. That keeps the
  native image modules out of anything that imports driveConnect.
- **Import screen** (`app/import.tsx`): the Drive list shows **"Readable folders (n documents)"** beside any
  encrypted files, and "No backups" only when there are neither. Choosing it asks for no passphrase and goes
  straight to the usual conflicts step or restore. Skipped items are shown on the conflicts step and in the
  "done" alert ("Couldn't restore 2 documents: Passport, Lease."). The decode-then-conflicts logic is shared
  (`proceed`).
- Strings: `driveBackup.restoreReadable`, `driveBackup.restoreSkipped`.

## Verification

- `src/backup/drive/__tests__/readableRestore.test.ts`: mirror a library with `readableMirror` into the fake Drive,
  then restore into an empty app. Photo (front/back), PDF (file plus a re-drawn cover and thumbnail), profile
  (front plus photo, profile details), people, tags, a custom Space with documents, a notes-only custom Space,
  note pins, reminders and links all come back, and the cards equal the originals. Restoring over the source app
  checks conflicts (document, note, person), merge, a single replacement and replace. Broken entries are skipped
  and listed: bad JSON, a missing PDF, a note without front matter, an id that fails the parser, and a cover that
  can't be drawn. Notes without a space line use the folder fallback. `parseNoteMarkdown` round-trips titled,
  untitled, spaced-title, empty-body, reminder/draft and unlinked notes, with built-in and custom Spaces, CRLF and
  plain values.
- `driveScreens.test.tsx`: the readable choice appears beside encrypted files with its count; it restores with no
  passphrase; skipped items appear in the alert and on the conflicts step; replace selection passes through;
  a Drive failure shows the error.
- `npx tsc --noEmit` is clean. `npx jest` ran 122 suites and 1123 tests, all passing.
- Not verified on a device: a real restore from Google Drive, and the real PDF cover rendering through the lazy import.

## Notes for review

- The restore's `exportedAt` (and so `lastExportAt` on a fresh phone and `notesBackedUpAt`) is the restore time.
  The tree has no single backup time.
- A custom Space whose name clashes with another custom Space in the tree is rejected for those items (they are
  skipped), because the parser would otherwise turn the whole snapshot away.
