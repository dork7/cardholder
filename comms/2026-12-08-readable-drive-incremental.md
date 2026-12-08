# Readable Drive backup: incremental runs, renames, moves and deletions

Task: implement GitHub issue #181 (https://github.com/dork7/cardholder/issues/181), parent spec #177.
Branch `dork7/readable-drive-incremental`, based on `dork7/readable-drive-setup` (#180, not yet merged).
Scope: readable-mode runs change only what differs (fingerprint compare, skip image loads for unchanged
documents), follow renames/moves/Space renames/Space deletion, trash documents once they leave
Recently deleted and deleted notes on the next run, trash a deleted custom Space's folder once empty of
recorded items. Never permanently delete; only touch recorded ids. Not in scope: drift repair (#182),
restore (#183), mode switching (#184), pickup (#185). Another worker does #183 in parallel.

---

claude (worker): Started. Building on MirrorState from #180 in src/backup/drive/readableMirror.ts.

claude (worker): Done. Changes in src/backup/drive/readableMirror.ts; tests in
src/backup/drive/__tests__/readableMirrorIncremental.test.ts. Worklog:
docs/worklog/2026-12-08-readable-drive-incremental.md. tsc clean, jest 122 suites / 1119 tests pass.
Decisions to review: a recorded document in Recently deleted keeps its name reserved in its Space
folder (new same-named document gets " (2)" until it leaves), and a deleted Space's folder keeps its
name while it still holds such a document.
