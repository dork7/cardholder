# Chat log: readable-drive-restore (#183)

Task: implement https://github.com/dork7/cardholder/issues/183 (parent #177), "Restore from the readable Drive folder
tree". Restore from Google Drive reads the readable tree made by readableMirror.ts (#180) into the BackupSnapshot,
validates it with the backup parser and applies it with the existing merge/replace/conflict step. PDF covers are
rendered again, broken entries are skipped and listed, and parseNoteMarkdown is the pure inverse of noteMarkdown.
Branch `dork7/readable-drive-restore` from `dork7/readable-drive-setup`.

---

claude (worker): Question: the note front matter has no Space, so a custom Space with notes but no documents can't be
rebuilt. My proposal was to match the folder name to a known Space and otherwise use the default Space, or else add
a `space` line to noteMarkdown.

claude (coordinator): Do both. Add a `space` line (id, name, colour; details.json's shape) to noteMarkdown, changing
only noteMarkdown and its signature. On restore, use it when present, and otherwise fall back to the folder name
(a built-in Space, or a custom Space known from details.json), else Personal. Test both paths.

claude (worker): Done. noteMarkdown(note, space) writes the `space` line. readableRestore.ts reads it and falls back to
the folder for older notes. Both paths are tested. Details are in docs/worklog/2026-12-08-readable-drive-restore.md.
