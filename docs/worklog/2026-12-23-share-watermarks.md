# Work log: reusable share watermarks

- Added `ShareWatermarkSheet` for choosing several saved text watermarks, entering another one, and keeping plain Quick share available.
- Saved watermark text in device SecureStore using the same this-device-only accessibility policy as other app secrets. Text is normalized, deduplicated, and bounded.
- Added `shareCardWithWatermarks(store, card, texts)`. It decrypts a temporary outgoing copy, applies every selected label to JPEG fronts and backs or every PDF page through CardPdf, then deletes temporary files when sharing closes or fails. Stored document images and PDFs are untouched.
- Added Android and iOS native copy rendering methods. PDF output is rasterized at a readable page size; the outgoing PDF copy no longer carries the original text layer.
- Verified TypeScript, focused JavaScript tests for persistence, selection, output and cleanup, and Android `:card-pdf:compileReleaseKotlin`. iOS native code has not been compiled in this worktree.
- Native watermark output is written to the share/ cache folder, which is cleared before every share, so a killed process can't leave marked copies in the cache root.
