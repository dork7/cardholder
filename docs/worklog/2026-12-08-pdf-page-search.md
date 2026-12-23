# PDF page search (#54)

- Single and batch PDF imports start indexing after the encrypted document is saved. Recreate .md uses the same reader. It reads one page at a time and prefers embedded text, using the existing on-device OCR for pages with blank, missing, or unavailable text layers.
- Android uses `PdfRenderer.Page.getTextContents` at API level 35 and later, and `PdfRendererPreV` on Android 12–14 with S SDK Extension 13 or later. Older devices use OCR for all pages. iOS uses the text from PDFKit with the same fallback. There is no extra PDF parser dependency.
- The existing encrypted `CardText.pages` array is the source for both Details (.md) and Home search. Replacing a PDF invalidates its old index, including replacements with the same page count. Metadata edits preserve completed page text.
- Startup backfill shares active PDF reads for the same document revision and skips already indexed documents. Progress counts documents. Cancel stops between pages and incomplete results are discarded. The final write checks the document revision inside the library write queue. Photo documents retain their previous reading behavior.
- The version-1 encrypted backup still restores PDFs with or without page text. A restored PDF without page text is eligible for backfill on launch.
- Indexing keeps the existing 10 MiB PDF import limit and 4,000 characters of searchable text per page. It processes every page, awaiting each native text read, OCR fallback and revision check in turn. It retains the page strings and at most one rendered page at a time. Text beyond the per-page limit is not searchable.

## Verification

- `npm ci` completed and patch-package applied successfully.
- `npx tsc --noEmit` and `npx jest` passed (119 suites, 1,062 tests).
- On Pixel_9_Pro (Android API 37), Home search found `EMBERQUARTZ`, invisible embedded text present only on page 3 of the imported fixture. Details showed that token and `SCANFALLBACK` from the image-only page 2. Recreate .md kept both results.
- A 300-page fixture with 270 text-layer pages and 30 scanned pages indexed in 2.74 seconds from save to encrypted text commit on a repeat batch import. Home search found `LASTPAGETERMINUS` on the scanned last page. The initial single-file run had an interrupted timing sample, and the debug process peaked at roughly 976 MiB PSS during that run with the existing eager thumbnail preview. This is whole-process memory, including the preview, and does not isolate the indexer's memory use.
- Gradle ran `:app:minifyReleaseWithR8` and assembled the release APK. The release cold-launched with Metro stopped and repeated the page-3 search and Recreate .md checks. Logcat contained no application crash or runtime error during the run. The release process reported 121 MiB PSS at Home. The emulator's UWB service had unrelated crash entries in the system crash buffer.
- The fixtures and screenshots are under `.e2e-runs/pdf-page-search/`. The test app used a separate Android application ID so the existing emulator install and its data could stay in place.
- iOS Swift source parsed successfully. Runtime verification was on the Android emulator.

## Acceptance references

- Import and Recreate .md feed the page reader in `app/edit/[id].tsx:413`, `app/batch-add.tsx:165`, and `app/card/[id].tsx:168`. The per-page text-layer and OCR paths meet in `src/images/pdf.ts:131`. The sealed write is in `src/cards/cardStore.ts:396`.
- Home searches the same in-memory Markdown that Details shows in `src/cards/documentSearch.ts:25` and `src/cards/cardMarkdown.ts:64`.
- Startup progress and cancellation use `src/app/AppProvider.tsx:231` and `app/index.tsx:73`. The completion filter and tests for cancellation and deduplication are in `src/cards/readBackfill.ts:96` and `src/cards/__tests__/readBackfill.test.ts`.
- New and old backup round-trips are covered by `src/backup/__tests__/backupService.test.ts:225` and `src/backup/__tests__/backupService.test.ts:240`.
