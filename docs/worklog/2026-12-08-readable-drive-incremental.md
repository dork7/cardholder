# Readable Drive backup: incremental runs, renames, moves and deletions (#181)

Parent spec #177. Builds on the MirrorState from #180 (`docs/worklog/2026-12-08-readable-drive-setup.md`).
Branch `dork7/readable-drive-incremental`, based on `dork7/readable-drive-setup`.

## What changed

All in `src/backup/drive/readableMirror.ts` (`mirrorLibrary`); `driveBackup.ts` is unchanged.

- **Only what differs is changed.** A file's new bytes are hashed and compared with the recorded
  fingerprint; `replace` is called only when they differ. Renames and moves happen only when the
  recorded name or Space differs. A run with nothing changed makes no upload, replace, rename, move,
  trash or create-folder calls (it still calls `folderExists` on each recorded folder, a read).
- **Picture and PDF loads are skipped** for a document whose `updatedAt` equals the new optional
  `MirrorDocument.updatedAt`. That is set only once all the document's files have been mirrored, and
  cleared whenever it differs, so a run that fails partway reloads next time. For an unchanged
  document, `details.json` is rebuilt from the card and the recorded file roles (`unchanged()`), which
  must match what `backupEntry` gave last time (`loaded()`). The no-change test checks this by asserting
  no `replace` and no `loadImage`/`loadPdf`. details.json is still rebuilt every run, so a renamed
  person, a Space's colour or a folder-to-tag change still reaches it.
- **Renames and moves**: a renamed document renames its folder (and `<name>.pdf`); a document moved
  to another Space moves its folder; a note moved moves its file; a renamed custom Space renames its
  folder. (Most of this already worked in #180; it's now tested as incremental behaviour.)
- **Deleted custom Space**: the app already moves its documents and notes to Personal, so they're moved
  in Drive. The Space's folder is trashed once no recorded document or note has that Space. While a
  recorded document from it is still in Recently deleted, the folder stays, and keeps its name (a new
  Space with the same name gets ` (2)` meanwhile).
- **Deleted documents**: a recorded document in Recently deleted is left exactly as it is (not even
  moved). Once it's gone from both the library and Recently deleted (erased, emptied, or purged after
  30 days), its folder is trashed and its record dropped. Its recorded name stays reserved in its Space
  folder while it's kept, so a new document with the same name gets ` (2)` until then.
- **Deleted notes** are trashed on the next run.
- Only recorded ids are ever replaced, renamed, moved or trashed; `remove` (permanent delete) is never
  called. A recorded id Drive no longer has is ignored when trashing.

Not done here: drift repair (#182; e.g. an unchanged file deleted by hand in Drive is not re-uploaded
now that unchanged files aren't touched), restore (#183), mode switching (#184), pickup (#185).

## Test changes

- New `src/backup/drive/__tests__/readableMirrorIncremental.test.ts` (15 tests). Its `run()` helper
  asserts, on every run, that every replace/rename/move/trash id was recorded in the mirror state, and
  that `remove` is never called.
- `readableMirror.test.ts`: the "problems are recorded" test now edits a note first, since a run with
  nothing changed no longer calls `replace` (which that test makes fail).

## Verification

- Tests written first: 11 of the 13 initial new tests failed before the change (move and Space rename
  already passed from #180).
- `npx tsc --noEmit`: clean. `npx jest`: 122 suites, 1119 tests pass.
- Not verified on a device against real Google Drive.
