# Recent tags on Home (#210)

- Home shows up to three recently used tags under Recently visited. Tapping one opens Documents filtered by it (`/documents?tag=…`). The section is hidden when there are none.
- A tag is used when it is added to a document (new document, edit, tag sheet, bulk tagging, Undo of a removal) or picked as a filter in Documents or on Home. Saving a document without adding a tag is not a use. Tags already on documents before this update are not listed until they are used.
- `src/cards/recentTags.ts` keeps the last 30 names, newest first, sealed in one settings row. `create` and `update` in `src/cards/cardStore.ts` record additions, so every screen is covered without changing it. A failed recording never fails the save.
- Home only offers tags some document still has, spelled as the document has them. A deleted or renamed tag drops out by itself and the next older one takes its place.
- Like visit history, the list is not in backups, does not count as a change to back up, and is cleared when a backup replaces the library.
