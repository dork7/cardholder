# Work log: saved tags and editable tag selection

- Added an encrypted registry for tags created from Manage Tags. Standalone tags remain available in document and note editors before they are attached to an item.
- Included saved tags in app snapshots and encrypted backups. Restoring a backup replaces or merges the registry with the same behavior as other library data.
- Added an Add tag action to Manage Tags. Deleting a tag also removes its standalone registry entry after attached items are updated.
- Added `TagSheet` replace mode: assigned tags open selected, each tap toggles the selection, and Save tags accepts an empty list so an item can lose every tag.
- Left the document detail screen to the root agent for integration because it is concurrently adding fullscreen preview there. See the session chat for the exact API.
- Verified TypeScript, focused tag tests, and the full Jest suite (129 suites, 1,212 tests) before the final note editor picker wiring.
