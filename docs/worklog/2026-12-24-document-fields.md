# Remove the document kind choice (#195)

- Removed the Document and Payment card choices from the editor. New and existing ordinary documents go straight to document fields.
- Kept payment fields editable for saved payment cards, with no migration or change to storage. Added coverage for preserving the other fields when changing the bank and revealing a masked number in Details.
- A recognized payment photo on an ordinary document skips payment suggestions and marks the side as read with empty search text. That prevents hidden payment fields or the number from entering the draft. Number confirmation is tracked separately in #196.
- All three new editor tests failed on main and passed after the change.
- Verified with `npx jest --runInBand` (1,240 tests across 132 suites), `npx tsc --noEmit` and `git diff --check`. All passed.

## Privacy follow-up

- Suppress both sides of search text if either photo contains a payment number. This also applies to batch import, startup backfill, Recreate .md and embedded PDF text.
- Added both editor read orders, real analysis during reindexing with the number on either side, and a PDF with the number on a later page. The other side's unlabelled security code must stay out of search and Markdown.
- Verification passed with all 1,245 Jest tests, all 16 focused reindexing tests, TypeScript and the whitespace check.

## Re-verify fixes (Codex probes on 57f214b)

- A payment number on either side now also takes back the other side's automatic name, tags, expiry and document key, and blocks later suggestions (`applyReadText(..., null)`, `applyAnalysis`).
- Suppression is persisted as `CardText.sensitive`. Reopening such a document restores it for every saved picture (and a PDF's other pages), so adding a back cannot index a security code. Replacing every flagged picture lifts it and leaves the remaining pictures to be read again after saving.
- `rereadCard` keeps a sensitive document blank: photos are not read again, and PDF reindexing keeps every page blank even when the embedded text layer does not show the number. Batch import saves the flag.
- Saving before a new picture is read no longer drops suppression: `planSave` keeps `SENSITIVE_TEXT` while the draft is sensitive, and a new PDF cover keeps the flag when its page text is dropped (`src/cards/__tests__/paymentSuppression.test.ts`).
