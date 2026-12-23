# Visible pan bounds in Show mode

[Issue #192](https://github.com/dork7/cardholder/issues/192) · [PR #193](https://github.com/dork7/cardholder/pull/193) · 2026-12-16

The portrait Show controls were absolutely positioned over the photo. Pan limits used the entire photo viewport, including the area under those controls, so the bottom of an enlarged photo could not be brought into view. Portrait controls now occupy their own layout space below the photo. The image viewport measures the remaining space, and its existing bounds calculation uses that visible size. Landscape keeps its side column.

Fit to screen now animates the pan offset to center with the scale, avoiding an immediate position jump. A pinch that finishes within 2% of fit snaps to 1×, so a PDF page gives horizontal paging back. The gesture tests cover the shorter portrait viewport, its top and bottom bounds, Fit from a panned position, and near-fit pinch. The screen tests cover the portrait control layout and PDF paging recovery.

## Verification

`npm test -- --runInBand --silent` passed 127 suites and 1,207 tests. `npm run typecheck` and `git diff --check` passed. Expo Android prebuild and `:app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=2` passed with JDK 17 and Node 22. The first build attempt was interrupted during native C++ compilation; the reduced-concurrency retry succeeded.

## Android emulator

I installed an Android 36 Google APIs ARM64 image, created a Pixel 9 Pro AVD (`cardholder_193`), and installed the release APK. Synthetic grid photo and three-page PDF fixtures were kept only on the disposable emulator.

- In portrait Show mode, [fit](assets/2026-12-16-image-pan/portrait-fit.png), [two-finger pinch](assets/2026-12-16-image-pan/portrait-pinch.png), [pan to the bottom edge](assets/2026-12-16-image-pan/portrait-bottom-reachable.png), and [Fit reset](assets/2026-12-16-image-pan/portrait-reset.png) worked. The last row of the photo is visible above the controls. Double-tap zoom and repeated drags also worked.
- In landscape Show mode, controls remained beside the [fitted photo](assets/2026-12-16-image-pan/landscape-fit.png), and [zoom](assets/2026-12-16-image-pan/landscape-zoom.png) followed by [drag](assets/2026-12-16-image-pan/landscape-panned.png) changed the visible grid area.
- In document preview, the final APK placed [Fit below the photo](assets/2026-12-16-image-pan/preview-fit-outside.png), and [dragging](assets/2026-12-16-image-pan/preview-panned-final.png) moved the photo.
- For the PDF, a horizontal swipe reached [page 2](assets/2026-12-16-image-pan/pdf-page-2.png). After zoom, a horizontal drag [panned page 2 without paging](assets/2026-12-16-image-pan/pdf-zoom-pan.png). Fit restored paging, and the next swipe reached [page 3](assets/2026-12-16-image-pan/pdf-after-fit-page-3.png). The final APK also placed [Fit below the PDF](assets/2026-12-16-image-pan/pdf-fit-outside.png).

The near-1× PDF pinch recovery and the Fit animation start are covered by Jest gesture tests; those two timing cases were not measured frame by frame on the emulator. Native iOS gestures were not tested.
