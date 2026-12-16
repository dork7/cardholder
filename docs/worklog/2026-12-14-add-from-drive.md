# Add from Drive and Android shares

[Issue #186](https://github.com/dork7/cardholder/issues/186) · 2026-12-14

**Add from Drive** appears on the **Add several files** screen when readable Drive backup and the Android Picker are available. Google Play services requests `drive.file` and allows multiple selections. Doc Keeper downloads only the selected file IDs using the Picker token. The Drive originals stay in place. [Google’s Android Picker guide](https://developers.google.com/workspace/drive/picker/guides/desktop-mobile-picker#use_the_google_picker_with_android_apps)

Single and multiple Android file shares use the same review as Drive selections. Choose a Space per file or use **Apply settings to all files**. The review starts with the filename stem, capped at 60 characters. PDFs keep their original bytes and run the existing all-page text indexing. JPG, PNG and HEIC files become front-only photo documents and run photo OCR. Unsupported files and PDFs over 10 MB are reported individually. The next readable backup mirrors the saved documents into their chosen Spaces.

The Android share module now reads content URIs through the sender’s grant, gives each cache copy a unique name, and emits the same file event structure for single and multiple shares.

## Verification

- `npx jest` passed all 126 suites and 1198 tests. The new tests cover Picker and share review, Space selection, type and size refusals, cancellation, and mirroring on the next run with the originals intact.
- `npx tsc --noEmit` passed. Expo config introspection confirmed the Android SEND and SEND_MULTIPLE filters. The changed Kotlin sources compiled against the cached Android, Expo and Play services libraries.
- Live Picker authorization, sharing from the Drive app, and HEIC decoding remain unverified on a device. The sandbox blocked the ADB daemon from binding its local socket.
