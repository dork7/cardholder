# Show at counter: toggles on the right, new icons (#176)

## What changed
- The rotate and full-brightness toggles in Show at counter line up at the end of the controls (`alignSelf: 'flex-end'` on the toggle row). That's the right edge in LTR and the left edge in RTL. In landscape they sit at the end of the side column.
- The retro `rotate` and `brightness` glyphs are replaced by two action icons:
  - `rotate-arrow`, a clockwise circular arrow;
  - `sun`, eight rays around a disc that is filled when full brightness is on and outlined when it's off.
- `IconButton` passes `selected` to `RetroIcon`. Labels, tooltips, test ids and the `selected` state are unchanged.

## Verification
- tsc, plus Jest on main after the merge: 1091 tests.
- `cardView.test.tsx` asserts the row's end alignment. The RetroIcon tests cover the sun filled and outlined.
- Release build on the Pixel_9_Pro emulator (screenshots in `assets/2026-12-08-staff-toggles-right/`):
  - LTR portrait: the toggles are at the right edge.
  - Landscape: at the end of the side column, with no overlap of the card.
  - RTL (app locale `ar`): mirrored to the left edge.
  - Cold launch with no crash in logcat.

## Notes
The code is by an opencode worker and finished by a Claude worker. The coordinator took the "after" screenshots and wrote this log, because the worker was stopped before writing them. For the RTL screenshot the per-app locale was set to `ar`; it has been reset since.
