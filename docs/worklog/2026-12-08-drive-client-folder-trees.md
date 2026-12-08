# Worklog: drive-client-folder-trees (issue #178)

Task: implement GitHub issue #178 — Drive client and fake Drive support folder trees; Drive backup gets a mode. Prefactor, no user-visible change.

## Plan
- `src/backup/drive/driveApi.ts`: add `createFolder(name, parentId?)`, `rename(id, name)`, `move(id, parentId)`, `replace(id, bytes)`, `trash(id)` to `DriveClient` and the REST implementation; keep `remove` (permanent delete).
- `test/fakeDrive.ts`: same operations on the in-memory fake (folders get parents; rename/move/trash/remove work on folders and files), plus `dropFile(folderId, name, bytes, granted)` helper; dropped files invisible to list/download until granted.
- `src/backup/drive/driveBackup.ts`: `DriveBackupConfig.mode: 'encrypted' | 'readable'`; `loadDriveBackup` defaults a missing mode to `encrypted` and validates it; `enable` saves `mode: 'encrypted'`. Readable mode not implemented yet.
- Tests: new `driveApi.test.ts` cases against a faked transport; new fake Drive tests; config mode tests (no mode → encrypted; enable saves encrypted).
- Verify: `npx tsc --noEmit` and `npx jest`.

## Progress
(opencode: done — see commits below)

- `src/backup/drive/driveApi.ts`: `DriveClient` gains `createFolder(name, parentId?)`, `rename(id, name)`, `move(id, parentId)`, `replace(id, bytes)`, `trash(id)`; `remove` kept for permanent delete. Resumable chunk loop shared by `upload` and `replace`.
- `test/fakeDrive.ts`: folders track parents; fake implements createFolder in a parent, rename, move, replace, trash (folders and files), remove, plus `dropFile(folderId, name, bytes, granted?)` and `grant(id)`. Dropped files are invisible to list/download until granted (drive.file model).
- `src/backup/drive/driveBackup.ts`: `DriveBackupConfig.mode: 'encrypted' | 'readable'`; `loadDriveBackup` defaults a missing mode to `encrypted` and rejects unknown modes; `enable` saves `mode: 'encrypted'`. Readable mode itself not built.
- Tests: 6 new faked-transport cases in driveApi.test.ts, 11 fakeDrive cases in test/__tests__/fakeDrive.test.ts, 4 config-mode cases in driveBackup.test.ts.

## Review fixes (claude's review of #178)
- `replace(id, bytes)` now starts the resumable session with `PATCH ${UPLOAD}/${id}?uploadType=resumable&fields=id` (was `POST ${UPLOAD}?...` with body `{}`, which created a new untitled file in root). Test asserts PATCH method and the `/files/<id>` URL.
- `DriveFile` gains `folder: boolean`. Real `list()` reads `mimeType`, sets the flag, includes child folders, and follows `nextPageToken` across pages. Fake `list()` mirrors this (files + non-trashed child folders, `folder: true`, size 0). Existing callers unaffected (drive restore filters backups by `.cardholder` name).
- Fake: trashing a folder now trashes its whole subtree recursively, so list/download/folderExists inside a trashed folder behave as trashed. Test added.

## Verification
- `npx tsc --noEmit`: clean.
- `npx jest`: 120 suites, 1086 tests, all pass (including all pre-existing Drive backup and screen tests).
