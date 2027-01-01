# Quick Access Home: pinned order across Spaces (#241)

The "My favorites" carousel on Home is now a Quick access grid: the first four pinned documents as 2 × 2 tiles, each showing its thumbnail, name and Space. The pins come from every Space, in their saved order, and sit directly under the header's search.

## What changed

- `src/showcase/QuickAccess.tsx` replaces the carousel in `app/index.tsx`. The tiles follow the pinned `position` (`sortCards`), which the store already kept.
- **View all N** appears under the grid only when more than four documents are pinned. It opens Documents → Pinned documents, as the heading arrow does.
- **Drag to reorder:** touch and hold a tile (300 ms), then drag it to another slot. The tile lifts while dragging; Reduce Motion skips the lift animation. On drop the new order shows at once and is saved with `store.reorderPinned`. If saving fails, the tiles go back and "Couldn't move the pinned document" shows.
- **Accessible alternative:** each tile has the screen reader actions Move earlier, Move later and Unpin from home. Move later on the fourth tile brings the fifth pin, from behind View all, onto Home.
- Pinning and unpinning reuse the existing paths: the Pin button on a document, the pin on Spaces rows, and long-press selection → Pin to home / Unpin from home. Unpinning never deletes. Existing pins and their order are unchanged, with no migration.
- **Privacy:** tiles use `DocumentArtwork`, which honours per-document blur. Opening goes through the normal `/card/:id` route behind App lock. Deleted documents are not in the library list, so they never show.
- The pinned order is stored in SQLite and is not touched by `setSpace`. A store test checks it survives a restart and a Space change.

## Pure helpers

`src/showcase/pinOrder.ts`: `movePinned(ids, from, to)` and `dropIndex(index, dx, dy, grid)`. The second is a worklet, RTL-aware, and clamped to the tiles on Home.

## Tests

- `home.test.tsx` covers the four tiles in saved order across Spaces and their tile surface in light and dark, blur, opening, when View all appears, the drag and save, the screen reader move and unpin actions, and the failed-save rollback.
- `pinOrder.test.ts` covers the helpers.
- `cardStore.test.ts` covers the order surviving a restart and a Space move.
- Not yet checked on a device. The shared emulator was in use by other workers.
