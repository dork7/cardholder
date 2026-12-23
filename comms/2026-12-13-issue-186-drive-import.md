# Issue #186: Add from Drive and Android share import

Task: Implement the selected import route after #179 found that a folder pick does not grant access to files added later. The work is on branch `codex/issue-186-drive-import`.

## Session history

- **codex:** Added an Add from Drive action for readable backup setups. Android's document picker can select one or more files from the Drive provider and copies them into the app cache for review.
- **codex:** Routed Android file shares through the same review so the user chooses a Space. PDF, JPG, PNG, and HEIC files are imported as documents; unsupported files and PDFs over 10 MiB receive a reason. The original Drive file is not modified.
- **codex:** Added tests for the native picker adapter, share intent flow, file limits, chosen Space, and the next readable mirror run. Full Jest suite, TypeScript typecheck, and Android Expo export passed. Expo lint was attempted; this repo has no lint configuration and Expo generated one that reports existing project errors, so its generated files were removed. A Drive app share on a device remains to be verified.
- **codex:** Independent verification found that an unfamiliar Drive `DocumentsProvider` URI could be turned into `/document/...` and mistaken for a local path. The share parser now prefers the original `content://` URI, which Expo FileSystem reads through `ContentResolver`, and native metadata no longer tries to resolve content URIs to local paths. A regression test passes a Drive-like URI with a bogus local path and checks that the original provider URI is copied. The picker and share copy now measure PDF bytes when size metadata is missing, and PDF reading enforces the same limit.
