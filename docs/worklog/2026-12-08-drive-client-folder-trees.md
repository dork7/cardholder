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

## Verification
- `npx tsc --noEmit`: clean.
- `npx jest`: 120 suites, 1084 tests, all pass (including all pre-existing Drive backup and screen tests).
