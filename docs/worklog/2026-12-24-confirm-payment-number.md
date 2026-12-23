# Confirm a payment number before saving (#196)

- A valid payment number stops ordinary text, title, expiry and tag extraction. Pending numbers belong to the current photos and stay outside the saveable draft. Replacing or removing a photo discards its pending number.
- Save waits for photo reads and asks about the masked number before any write. Cancel or dismissal leaves the editor open without writing the file or number. Batch add asks for each recognized file and keeps declined items in review.
- Confirmation saves the original document and a number-only payment record. The duplicate key is derived after confirmation. Both sides of OCR stay out of storage. Details masks the number until revealed, and Markdown shows only its ending.
- Existing payment records keep their fields on load, ordinary edits and rescans of the same number. A different detected number requires explicit confirmation before replacing old payment details and expiry.
- Verification passed with `npx jest --runInBand` (1,256 tests in 132 suites), `npx tsc --noEmit` and `git diff --check`.
