# Work log: Space deletion choice

- Added a first step when deleting a custom Space: keep documents in Personal or move the Space's active documents to Recently deleted. The latter requires a second confirmation and remains restorable for the configured retention period.
- Both paths move notes to Personal. The delete-documents path clears note links to documents moved to Recently deleted, including notes that were in another Space.
- Kept deletion atomic with the Space registry change. Previously deleted documents are reassigned to Personal so they can still be restored.
- Wrapped the Spaces scroll content in `KeyboardAvoid` so its search field and content move above the keyboard.
- Verified with `npm run typecheck` and the focused Space store and screen tests.
