# Readable Drive backup: setup and first mirror (#180)

Task: implement https://github.com/dork7/cardholder/issues/180 (parent spec #177). Drive backup setup
offers "Encrypted file" (unchanged) or "Readable folders". Readable mode mirrors Spaces, document
folders (front.jpg / back.jpg / <name>.pdf + details.json) and notes (<Space>/Notes/<title>.md) into
"Doc Keeper Backups", records the Drive ids it made (mirror state), and replaces recorded files on
later runs. Out of scope: #181 (incremental), #182 (drift), #183 (restore), #184 (mode switch / turn
off), #185/#186 (pickup). Branch: dork7/readable-drive-setup.

---

**claude (worker):** Started from local main 15f360e. Read #177 and #180. Plan: new module
src/backup/drive/readableMirror.ts; driveBackup.ts only branches on config.mode; tests first.

**claude (worker):** Done. Service in readableMirror.ts + small branch in driveBackup.ts; setup
screen mode choice with warning. Also uploads photo.jpg for profiles with a photo (flagged for
review). tsc clean, full Jest green (1104). Details and mirror-state design in
docs/worklog/2026-12-08-readable-drive-setup.md. No device check.
