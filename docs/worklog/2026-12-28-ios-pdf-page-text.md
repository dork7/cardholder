# PDF page text on the iOS Simulator

On 28 December 2026, all four checks in [#200](https://github.com/dork7/cardholder/issues/200) passed on an iPhone 17 simulator running iOS 27.0. I used a Debug build of `74afd1e` with Xcode 27.3, Metro and the native PDFKit and Vision modules. No app changes were needed.

## Four-page import

I selected **Use a PDF** and kept pages 1 and 2 as the front and back. The synthetic PDF had embedded text on pages 1–3 and a raster image on page 4. PyMuPDF extraction confirmed that only page 3 contained “Kingfisher” and page 4 returned an empty string.

- Home search for “Kingfisher” returned the document. Details showed “Kingfisher Lagoon” under Page 3.
- **Read text again** is the current label for Recreate .md. The action entered its reading state and completed without an error. Details retained page 3 and showed “Watermelon Orchard” under Page 4.
- Searching for “Watermelon” returned the same document with a page 4 excerpt. The word appeared only in the raster image.

## Large import

The second PDF was 10,176,848 bytes (9.71 MiB) with 299 text pages, one image-only page and a distinct raster patch per page. The app imported it without crashing. Searching for “Sunflower” returned “Sunflower Meadow” on page 300.

I sampled simulator screenshots about every 0.6 seconds against a monotonic clock. File selection to the 300-page preview took about 7.5 seconds. **Add document** to Home took about 5.5 seconds. That totals roughly 13 seconds of waiting, excluding time spent in the editor. Background indexing was checked separately by search and was not timed. These are single-run simulator observations. Real Android device timing and memory remain open on [#54](https://github.com/dork7/cardholder/issues/54).

## Verification

The simulator build and `npm run typecheck` passed. `npm test -- --runInBand` passed all 1,342 tests in 138 suites.

## Screenshots

<img src="assets/ios-pdf-200/page-3-search.png" width="260" alt="Home search finds Kingfisher">
<img src="assets/ios-pdf-200/page-3-details.png" width="260" alt="Details shows Kingfisher Lagoon on page 3">
<img src="assets/ios-pdf-200/reading.png" width="260" alt="Read text again in progress">
<img src="assets/ios-pdf-200/page-4-details.png" width="260" alt="Page 4 after rereading">
<img src="assets/ios-pdf-200/ocr-search.png" width="260" alt="Home search finds Watermelon">
<img src="assets/ios-pdf-200/preview.png" width="260" alt="Preview reports 300 pages">
<img src="assets/ios-pdf-200/page-300.png" width="260" alt="Home search finds Sunflower on page 300">
