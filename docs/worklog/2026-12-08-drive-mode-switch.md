# Switch Drive backup modes and turn off readable backup (#184)

Ticket: https://github.com/dork7/cardholder/issues/184 (parent spec #177). Branch `dork7/drive-mode-switch`,
based on `dork7/readable-drive` (#180 + #181 + #183, not on main yet). `readableMirror.ts` is unchanged
(only `mirrorLibrary` / `emptyMirror` are called), so it doesn't overlap the #182 drift work.

## What changed

### Service (`src/backup/drive/driveBackup.ts`)

- **`switchMode(target)`**, with `target` `{ mode: 'readable' }` or `{ mode: 'encrypted', passphrase }`. It runs
  in `exclusive` like enable, runs and disable. It refuses a short passphrase before touching Drive, and
  refuses when backup is off or already in that mode. It uses silent tokens (no account chooser), like
  "Back up now". Resolves `'switched'`.
- **Encrypted → readable** (`toReadable`): builds the full tree with `mirrorLibrary` into the same top
  folder, into a fresh mirror state. Nothing is saved during the build. If the build or saving the new
  setting fails, the Space folders it made go to Drive's trash (best effort) and the saved encrypted setting,
  its files and the passphrase are untouched. Only after the readable setting is saved: `lastRun` /
  `lastExportAt` are set, the passphrase is cleared, and the recorded `.cardholder` files are deleted.
- **Readable → encrypted** (`toEncrypted`): encodes and uploads the encrypted file. Then it stores the
  passphrase and saves the encrypted setting (`files: [id]`). If either fails, the passphrase is cleared again,
  the old setting is saved back, and the uploaded file is removed. Only after that are the recorded Space
  folders trashed (they hold every document folder and Notes folder the mirror made). The top folder stays,
  since it holds the encrypted file. The mirror state is then dropped.
- **Leftovers**: once a switch has succeeded, failing to delete an old file doesn't undo it. Undeleted
  `.cardholder` ids stay in `files` and a readable run now prunes `files` down to 0. Untrashed Space folders
  stay in `mirror`, which an encrypted setting may now carry, and an encrypted run trashes them. `loadDriveBackup`
  validates `mirror` in either mode.
- **Turning off** with remove: deletes recorded files, trashes the recorded Space folders, then the top folder
  if it's empty: trashed in readable mode, removed (as before) in encrypted mode. A Space folder Drive no longer
  has counts as done. Keep is unchanged (leaves everything).
- Small shared helpers: `trash`/`prune`/`trashMirror`/`succeeded`. `prune` now treats a file Drive no longer
  has as deleted, so a hand-deleted backup can't make every later run fail.

### Screen (`app/drive-backup.tsx`)

An enabled setup gets a "Kind of backup" panel with **Switch to readable folders** / **Switch to an encrypted
file**. Nothing happens until it's pressed. It opens a prompt:
- to readable: the readable warning, plus what happens (folders first, then the encrypted backups are deleted
  and the passphrase forgotten);
- to encrypted: the encrypted hint, the passphrase advice, what happens, and passphrase + "Type it again"
  fields (same 12-character minimum and mismatch messages as setup).
Then a Switch button and Cancel. Success shows an alert and the new mode; failure shows "Couldn't switch the
kind of backup, so your backup in Drive hasn't changed…". Turning off readable backup has its own body text
(folders go to Drive's trash). New strings in `strings.driveBackup`: `switchTo`, `switchBody`, `switching`,
`switched`, `switchFailed`, `disableBodyReadable`.

## Verification

- `src/backup/drive/__tests__/driveModeSwitch.test.ts` (16 tests, fake Drive): both directions leave exactly one
  backup kind (tree checked, encrypted file decodes with the new passphrase, a file/folder the app didn't record
  stays, no permanent delete in readable → encrypted); a run after switching; failure partway through the tree
  build, failure saving the switch, failed upload, failure after upload (keystore) all leave the old setting,
  files and passphrase as they were with nothing new left visible; leftovers after a successful switch are
  removed by the next run (both directions); short passphrase, same mode and backup off are refused; the
  switch waits for a run in progress; readable turn-off with keep, with remove (tree and top folder trashed),
  with an unrecorded file in the top folder (folder stays), and with a Space folder already gone.
  14 of the first 15 failed on the base service (keep already worked).
- `driveScreens.test.tsx` (6 new): the switch control on an encrypted setup with nothing changed; warning then
  switch to readable; cancel; passphrase prompt with too-short and mismatch checks then switch to encrypted;
  failure message; readable turn-off body and remove.
- `npx tsc --noEmit` clean. `npx jest`: 124 suites, 1160 tests pass.
- Not verified on a device against real Google Drive, or the screen's look.

## Notes for review

- If the app is killed mid-switch (encrypted → readable), the partly built tree isn't recorded anywhere, so it
  stays in Drive and isn't cleaned up. The encrypted setting is intact. Recording a pending mirror would fix
  this but needs another setting field; left out.
- If the passphrase can't be cleared after switching to readable, it stays in secure storage until backup is
  turned off (best effort, the switch still succeeds).
