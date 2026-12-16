# Android Drive picker folder access

**Task:** Run [#179](https://github.com/dork7/cardholder/issues/179) using Doc Keeper's registered Android OAuth client and `drive.file` to determine whether a folder pick grants access to later Drive uploads.

**codex:** The user approved the emulator's signed-in account for the two synthetic files. The temporary probe used the registered release signing certificate and created an isolated Drive fixture.

**codex:** The Picker callback confirmed the app-created folder. Two later uploads from the Drive app were absent from both parent listings and returned HTTP 404 by known file ID. A distinct silent token produced the same result. The test fixture was moved to Drive trash and the original emulator APK restored. See the [worklog](../docs/worklog/2026-12-12-drive-picker-folder-access.md) for parameters and exact steps.
