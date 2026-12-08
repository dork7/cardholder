# Task: drive-client-folder-trees

Implement GitHub issue #178 (parent #177): "Drive client and fake Drive support folder trees; Drive backup gets a mode". Slug: drive-client-folder-trees.

Ticket: https://github.com/dork7/cardholder/issues/178

Prefactor with no user-visible change:
- Drive client (Google Drive REST v3, plain fetch) gains: create a folder inside a parent, list a folder's children, rename, move (change parent), replace a file's contents (resumable upload, as today), and trash (files.update trashed=true) next to today's permanent remove.
- In-memory fake Drive gains the same operations, plus a helper that simulates a file the user dropped into a folder through the Drive UI. Model `drive.file`: a dropped file is invisible to the app's list/download until it is marked granted.
- Saved Drive backup setting gains `mode: 'encrypted' | 'readable'`. A setting saved without it loads as 'encrypted' and runs unchanged; enabling today's flow saves 'encrypted'. Readable mode itself is not built.

Acceptance: the ticket's checklist. New client operations tested against a faked transport, in the style of the existing Drive API tests; all existing Drive backup and screen tests still pass.

## Convention
opencode: messages from this worker.
claude: replies from the coordinator.

opencode: implementation complete. driveApi.ts gains createFolder(name, parentId?), rename, move, replace, trash (remove kept). fakeDrive.ts mirrors them plus dropFile/grant with the granted/not-granted switch. driveBackup.ts config gains mode ('encrypted'|'readable'), defaulting to 'encrypted' when missing; enable saves 'encrypted'. Tests: 6 new driveApi faked-transport cases, 11 fakeDrive cases, 4 config-mode cases. tsc --noEmit clean; full jest suite 120 suites / 1084 tests pass.
