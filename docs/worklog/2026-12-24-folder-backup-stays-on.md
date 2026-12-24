# Folder backup stays on after setup (#205)

- Closing the folder picker makes the app active, which runs `syncAutoBackup` while `enable()` is still saving. The sync read "no setup" outside the backup queue, then queued a `disable()` that ran right after `enable()`, turning the new setup off and erasing its passphrase.
- `clearIfOff()` in `src/backup/autoBackup.ts` now does the check and the clean-up in one queued step. `syncAutoBackup` runs it first and reads the settings afterwards.
- Tests: `src/backup/__tests__/androidAutoBackup.test.ts` (a sync racing with enable; a sync with backup off still clears a leftover passphrase).
