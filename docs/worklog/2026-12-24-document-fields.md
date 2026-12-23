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

## Re-verify fixes (Codex probes on 57f214b), as merged into #203

- #202 persists suppression as `CardText.sensitive`; `rereadCard` keeps such a document blank, and PDF reindexing keeps every page blank even when the embedded text layer does not show the number.
- In #203 a detected number is confirmed and saved as a payment card, whose OCR is never stored or reread, so #202's editor-side suppression (`sensitiveSides`) is replaced by the confirmation flow. A legacy document already flagged sensitive stays blank when edited because `toCardText` blanks flagged text.
- #202's later fix keeps the flag through `planSave` with unread sides and through a PDF cover change; both apply here too (`src/cards/__tests__/paymentSuppression.test.ts`).
