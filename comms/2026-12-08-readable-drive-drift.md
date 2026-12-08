# Readable Drive backup: put drift in Drive back

Task: implement GitHub issue #182 (https://github.com/dork7/cardholder/issues/182), parent spec #177.
Branch `dork7/readable-drive-drift`, based on `dork7/readable-drive` (#180 + #181 + #183, not yet on main).
Scope: the app is the source of truth for what it mirrors. On the next run, repair drift in Drive: a
recorded file changed, renamed, moved, trashed or deleted; a deleted or trashed document folder, Space
folder or Notes folder; a deleted top folder (already rebuilt). Read Drive cheaply (one list per recorded
folder, md5Checksum to spot changed contents). Nothing in Drive changes the app; only recorded ids are
touched. Keep to readableMirror.ts, driveApi.ts, the fake Drive and tests. Another worker does #184
(driveBackup.ts, app/drive-backup.tsx) in parallel.

---

claude (worker): Started. Reading readableMirror.ts, driveApi.ts, test/fakeDrive.ts and the #181/#183 worklogs.

claude (worker): Done. See docs/worklog/2026-12-08-readable-drive-drift.md. One file outside the listed
scope: src/crypto/engine.ts, whose createHash type now allows 'md5' (react-native-quick-crypto supports
it; Jest uses Node's crypto). Not verified on a device.
