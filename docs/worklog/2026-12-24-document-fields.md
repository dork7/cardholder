# Remove the document kind choice (#195)

- Removed the Document and Payment card choices from the editor. New and existing ordinary documents go straight to document fields.
- Kept payment fields editable for saved payment cards, with no migration or change to storage. Added coverage for preserving the other fields when changing the bank and revealing a masked number in Details.
- A recognized payment photo on an ordinary document skips payment suggestions and marks the side as read with empty search text. That prevents hidden payment fields or the number from entering the draft. Number confirmation is tracked separately in #196.
- All three new editor tests failed on main and passed after the change.
- Verified with `npx jest --runInBand` (1,240 tests across 132 suites), `npx tsc --noEmit` and `git diff --check`. All passed.
