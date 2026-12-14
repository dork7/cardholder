# ADR, privacy policy and glossary for readable Drive backup (#187)

[Issue #187](https://github.com/dork7/cardholder/issues/187) · parent #177 · 2026-12-14

- **ADR-0012** (`docs/adr/0012-readable-folders-in-google-drive.md`): readable folders as the user's choice with a warning, the mirror layout, the app as source of truth, staying on `drive.file` (restricted scopes ruled out by the Workspace user-data policy and CASA), and the Step 0 result (#179: a folder pick does not cover later files), which chose explicit imports (#186: Add from Drive and the share target). ADR-0010 and ADR-0005 now point to it.
- **Privacy policy** (`site/privacy.html`): the Drive paragraph covers both kinds, says plainly that readable folders are unencrypted and readable by Google and anyone in the Google account, and covers Add from Drive / share in. The site FAQ answer "Does Doc Keeper send my documents anywhere?" mentions Drive backup.
- **In-app privacy text** (`strings.privacy.paragraphs`): no longer says documents are stored "only on this phone" or that the app connects only for purchases and updates; a new paragraph covers Drive backup and both kinds.
- **Glossary**: the intro's "Nothing leaves the phone" is qualified; a new *Backing up* section defines Backup, Google Drive backup, Encrypted file, Readable folders and Add from Drive (UI terms).
- `docs/design.md`: the Drive backup bullet mentions readable folders and imports.

Tests: 1,187 pass; typecheck clean. Docs and strings only.
