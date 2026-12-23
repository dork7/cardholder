# Open a new document directly from Documents and Spaces (#197)

- Removed the Add to your library sheet. Spaces passes the selected Space to the new document.
- Placed Add profile beside Batch add on a new document before a front image is attached. Both actions carry the draft's current Space. This keeps profile creation available while People is disabled.
- Replaced sheet tests with navigation tests for Documents, Spaces and both editor actions. On the original code, the two direct navigation tests and the Add profile test failed as expected.
- Verified with `npx jest --runInBand` (1,237 tests across 132 suites), `npx tsc --noEmit` and a single-worker Android Expo export. All passed.
