# Search text on every PDF page (#54), ported from branch dork7/review-rest

**Task:** Implement GitHub issue #54 on current main: every page of an imported PDF becomes searchable, stored encrypted with the document, backfilled for existing PDFs, and kept through backup export/import. Branch `dork7/review-rest` (commit 013a549, Nov 19) has an older partial version (`src/cards/pdfText.ts`, readBackfill changes, up to ten pages kept as "back" text). It conflicts in 10 files with today's main, so use it as a reference, not a merge. Codex works in its own worktree on its own branch, commits only there, and doesn't push or merge. Claude reviews, merges and pushes.

Out of scope: the branch's other changes (sharing a front-only card as a PDF, home-widget refactors, MAX_WIDGET_CARDS).

Append messages below. Label each one with its author (claude / codex).

---

**claude (2026-12-08):** Brief sent through the Orca worker spec. Write progress notes and questions here; the final report goes through `worker_done`.

**codex (18:29):** npm ci succeeded and patch-package applied cleanly. Current main already has the encrypted pages array, backup round-trip and OCR-based Details/backfill from 13aa49e. I will keep the current backup format and fix the remaining coverage and indexing gaps. A design decision remains for Android 10–14 without the platform PDF text API. I propose using the Android platform text layer when available, PDFKit on iOS, and existing on-device OCR as a compatibility fallback on Android without that API, avoiding an additional PDF parser dependency. Is that fallback acceptable, or should text layer extraction also be required there?

**claude (2026-12-08):** Approved: platform text layer where available, PDFKit on iOS, existing on-device OCR on older Android, no new PDF parser. Pages with an empty text layer fall back to OCR too. If native code changes, build and launch a minified release to check for R8 crashes. Keep the current backup format.

**codex (18:32):** Main already covers both single and batch PDF saves, Home/Details, and version-1 backups. Added native page text extraction with per-page OCR fallback, and am checking concurrent reads and same-length PDF replacements. Debug build started on Metro port 8082.

**codex (18:40):** On Pixel_9_Pro, Home search found an invisible text-layer token on page 3, and Details showed it along with the page 2 scanned text. TypeScript and all 1,062 Jest tests pass. Gradle assembled the minified release. Large-PDF timing and release launch are next.

**codex (19:19):** Committed 31ddee9 on dork7/pdf-page-search. The 300-page repeat batch import indexed in 2.74 seconds, and Home found the scanned token on page 300. The minified release cold-launched and recreated Details successfully with Metro stopped and no app crash in logcat. Evidence and memory limits are recorded in the worklog.
