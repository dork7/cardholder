# Work log: one Space for a batch

- Moved Space assignment from each file's fields to the batch form, so the choice applies to files already selected and files added later.
- Made `saveBatch` use the first batch item's Space for every saved document. Per-file names and tags remain independent.
- Covered batch Space changes in the screen test and mixed per-file Space values in the save test. Existing tests cover local photos, PDFs, Drive imports, and the shared-photo path.
- Verified with `npm run typecheck` and the focused batch import and screen tests (9 passed).
