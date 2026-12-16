# Pan the image while zoomed

[Issue #192](https://github.com/dork7/cardholder/issues/192) · 2026-12-14

- A one-finger drag moves the enlarged photo at the selected zoom. The viewer measures the contained photo and clamps each axis to its visible edge. When the viewport changes size, it uses the new bounds.
- Pinch, double-tap and the screen reader zoom actions remain available. **Fit to screen** restores the centered photo and clears its offset. In Show mode the button sits with the viewer controls and stays upright when the photo turns.
- Document scrolling, the navigation swipe and PDF paging pause during zoom so they cannot take an image drag. The viewer's explicit Flip and Done actions remain available.

## Verification

- `npm test -- --runInBand` passed 127 suites and 1,203 tests. The gesture tests cover successive drags at a fixed zoom, pinch limits, both orientations, and fit reset. The screen tests cover Show mode, Flip, and re-enabling PDF paging after reset.
- `npm run typecheck` and `git diff --check` passed. The Android ARM64 release variant built for an isolated QA app ID.
- On the Pixel 9 Pro emulator, a double-tap and horizontal drag moved the photo in portrait. In landscape, a two-finger pinch and a diagonal drag moved the photo at the same zoom. Further drags at the edge produced byte-identical screenshots. **Fit to screen** centered the full photo again. [Portrait pan](assets/2026-12-14-image-pan/portrait-panned.png) · [Landscape zoom](assets/2026-12-14-image-pan/landscape-zoomed.png) · [Landscape pan](assets/2026-12-14-image-pan/landscape-panned.png) · [Landscape fit](assets/2026-12-14-image-pan/landscape-fit.png)
- Native iOS gestures were unverified.
