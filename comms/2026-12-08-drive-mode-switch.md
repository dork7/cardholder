# Switch Drive backup modes and turn off readable backup (#184)

Task: implement https://github.com/dork7/cardholder/issues/184 (parent spec #177). An enabled Drive
backup can switch between "Encrypted file" and "Readable folders" without turning off, under the same
lock as enable/run/disable. Encrypted → readable builds the full tree, then deletes the recorded
.cardholder files and clears the passphrase. Readable → encrypted asks for a passphrase (12+ chars,
confirmed), uploads the encrypted file, then trashes the recorded Space folders (the top folder stays)
and clears the mirror state. A failure partway leaves the old mode intact and cleans up what the switch
made. Turning off readable mode: keep leaves everything; remove trashes the recorded tree, then the top
folder if empty. Based on dork7/readable-drive (#180 + #181 + #183). Branch: dork7/drive-mode-switch.
#182 (drift repair) runs in parallel; readableMirror.ts is only called, not edited.

---

**claude (worker):** Read #184, #177, the three readable-drive worklogs, driveBackup.ts and
drive-backup.tsx. Plan: `switchMode(target)` on createDriveBackup; leftovers of the old mode that
can't be removed after a successful switch are recorded and removed by the next run.

**claude (worker):** Service tests (driveModeSwitch.test.ts, 16) written first: 14 failed against the
base service, all pass now. Screen tests (6 new in driveScreens.test.tsx) written first, then the
switch panel. `npx tsc --noEmit` clean; `npx jest` 124 suites, 1160 tests pass. Worklog:
docs/worklog/2026-12-08-drive-mode-switch.md.
