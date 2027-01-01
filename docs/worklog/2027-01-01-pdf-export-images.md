# Export as image for PDFs (#225)

A PDF document's More menu now has **Export as image**, under Export as PDF. It renders every page as a separate JPEG (`<name>-page-1.jpg`, `-page-2.jpg`, …, longest edge `IMAGE_MAX_EDGE`) and opens the system share sheet once with all of them, in page order.

## What changed

- `CardPdf.shareFiles(uris, mimeType)` is a new native method that shares several cache files in one sheet and resolves when the sheet closes. `expo-sharing` only takes one file.
  - Android: `ACTION_SEND` for one file, `ACTION_SEND_MULTIPLE` for more, with the `FileSystemFileProvider` content URIs, a read grant through `ClipData`, and a chooser. The module now depends on `androidx.core` for `FileProvider`.
  - iOS: `UIActivityViewController` with the file URLs. It is presented from the top view controller and anchored to the centre on iPad.
- `exportPdfImages(store, card)` in `src/share/shareCard.ts` reads the stored PDF, renders each page with `renderPages` into the share cache and calls `shareFiles`. It then clears the cache. The stored PDF is only read.
- The menu item shows only for PDF documents, and only on builds with `shareFiles` (`canShareFiles`). Older builds hide it instead of failing. It goes through the same ID or profile share warning as Export as PDF.
- On failure: "Couldn't export the pages", suggesting Export as PDF instead.

## Checks

- Unit tests cover a 1-page PDF (one image) and a 3-page PDF (three images in order) in one share call, that the PDF is not written, and that nothing is shared for a photo card or a missing PDF. They also cover the menu item, hiding it on older builds, and the error alert.
- `./gradlew :card-pdf:compileDebugKotlin` passes.
- Not yet checked on a device. A new native build is needed; the shared emulator was in use by other workers.
