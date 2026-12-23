# 2026-12-08 — Drive restore after turning backup off (#175, parent #125)

## What changed
- `createDriveRestore` (`src/backup/drive/driveBackup.ts`): when Drive refuses the first token
  (401), the one retry clears that token and asks Google **interactively** again, so the account
  chooser and consent can show. Every later token is silent; at most one interactive retry.
- New string `strings.driveBackup.restoreAuthFailed`: "Google didn't give Doc Keeper access to
  Drive. Try again and allow access."
- `app/import.tsx`: an auth failure (listing or downloading) shows the new message; other failures
  keep the connection message. Cancelling stays quiet.
- `test/fakeDrive.ts`: `withTokens(client, token, refused)` wraps the fake client in the real
  client's token handling (cached token, one `token(true)` retry after a 401), with revoked tokens.

## Why
Cause confirmed in code: `disable()` revokes access, Play services can still return the cached,
revoked token, the 401 retry cleared it but called `authorize(false)` (no UI), which threw
`DriveError('auth')`, and the import screen showed every non-cancel error as "Couldn't reach your
Google Drive".

## Verification
- Tests first (red): restore after a revoked token; at most one interactive retry; import screen
  shows the auth message for `auth` and the connection message for `network`.
- Green after the fix. `npx tsc --noEmit` clean; `npx jest` 120 suites / 1089 tests pass.
- Not verified on a device/emulator (the G-08/G-09 rows of the #165 device test).
