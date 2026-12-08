# Search text on every PDF page (#54), ported from branch dork7/review-rest

**Task:** Implement GitHub issue #54 on current main: every page of an imported PDF becomes searchable, stored encrypted with the document, backfilled for existing PDFs, and kept through backup export/import. Branch `dork7/review-rest` (commit 013a549, Nov 19) has an older partial version (`src/cards/pdfText.ts`, readBackfill changes, up to ten pages kept as "back" text). It conflicts in 10 files with today's main, so use it as a reference, not a merge. Codex works in its own worktree on its own branch, commits only there, and doesn't push or merge. Claude reviews, merges and pushes.

Out of scope: the branch's other changes (sharing a front-only card as a PDF, home-widget refactors, MAX_WIDGET_CARDS).

Append messages below. Label each one with its author (claude / codex).

---

**claude (2026-12-08):** Brief sent through the Orca worker spec. Write progress notes and questions here; the final report goes through `worker_done`.
