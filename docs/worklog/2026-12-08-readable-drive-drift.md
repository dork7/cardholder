# Readable Drive backup: put drift in Drive back (#182)

Parent spec #177. Branch `dork7/readable-drive-drift`, from `dork7/readable-drive`.

## What changed

- `src/backup/drive/readableMirror.ts`: each run now reads Drive's view of the recorded mirror and puts
  back whatever drifted. The app is the source of truth; Drive never changes the app.
  - `locate(id, parentId)`: a recorded id is looked for in the listing of the folder it belongs in (one
    `list` per recorded folder, cached for the run; a folder made this run is known empty). Only an id
    missing from there gets a `fileInfo` lookup, which says whether it was moved elsewhere (it's moved
    back) or trashed/deleted (it's made again).
  - `folder()` (Space, Notes and document folders): renames back when Drive's name differs from the
    app's, moves back when not in place, and creates a new folder when trashed or deleted. This replaces
    the old `folderExists` + app-side `moved` flag: an app move and a user move are the same repair.
  - `file()`: renames/moves back the same way; replaces the contents when the app's bytes differ from
    the recorded fingerprint *or* Drive's `md5Checksum` differs from the recorded md5; uploads again when
    trashed or deleted.
  - `MirrorFile.md5`: md5 of the bytes uploaded (what Drive reports as md5Checksum). A mirror recorded
    before #182 has none; the first run takes Drive's md5 as the baseline without replacing anything.
  - An unchanged document (#181's no-load path) is checked first (`drifted`): if any recorded picture or
    PDF was changed, trashed or deleted in Drive, its bytes are loaded then and only for that document.
  - Notes: a fresh Notes folder no longer needs a special case; locate finds the old note files gone.
- `src/backup/drive/driveApi.ts`: `DriveFile.md5Checksum`, added to `list` fields; new
  `fileInfo(id)` (files.get with the same fields + trashed; null when trashed or 404).
- `src/crypto/engine.ts`: `createHash` type allows `'md5'`.
- `test/fakeDrive.ts`: md5Checksum on files, `fileInfo`, `user.edit/rename/move/trash/remove` to
  simulate Drive-UI drift without counting as client calls (`remove` deletes the subtree, as Drive
  does), `findFolderId`.
- `test/readableMirrorHarness.ts`: the readable-mode setup from the #181 tests, shared with the new
  drift tests; adds `reads()` (list/fileInfo/folderExists/download calls) and `setMirror`.

## Why

#182: mirrored files or folders edited, renamed, moved, trashed or deleted in Drive must be put back
on the next run, cheaply on a run with no drift.

## How it was verified

- `src/backup/drive/__tests__/readableMirrorDrift.test.ts` (written red first, 10 failing): one test per
  drift kind against the fake Drive — changed picture (only that document's images loaded), changed
  PDF/details.json/note, renamed files, moved files (into another app folder, out to My Drive, a note
  into another Space), moved+renamed+changed file, trashed/deleted files, trashed/deleted document
  folders, renamed/moved document folders, trashed Space folder, deleted custom Space folder,
  renamed/moved Space folders, trashed/deleted/renamed/moved Notes folders, deleted top folder. Each
  checks Drive's tree is back as the first run left it and the app's documents, images, notes, people
  and Spaces are unchanged. Plus: no drift makes zero upload/replace/rename/move/trash/createFolder
  calls, at most one list per recorded folder and no fileInfo/download; user-added files are left
  alone; a pre-#182 mirror (no md5) changes nothing.
- `driveApi.test.ts`: list returns md5Checksum; fileInfo for file, folder, trashed, 404 and error.
- The harness's run() still asserts only recorded ids are replaced/renamed/moved/trashed, never removed.
- `npx tsc --noEmit` clean; `npx jest`: 124 suites, 1156 tests pass.

## Not verified

- md5 via react-native-quick-crypto on a device, and Drive's real md5Checksum against it.
- Documents in Recently deleted and a deleted custom Space's kept folder are not checked for drift
  (they are only waiting to be trashed).
