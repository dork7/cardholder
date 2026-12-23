# PR #191 conflict resolution

Merged current main into `codex/issue-186-drive-import`. Main already contained the issue #186 Drive picker and Android share import, so the resolved tree uses that implementation and keeps the branch's additional safeguards: shared `content://` URIs take priority over misleading local paths, and PDFs with missing size metadata are measured before review or reading. Added regression coverage for the provider URI and unknown size cases.

Verification: clean `npm ci` applied the `expo-share-intent` patch; TypeScript typecheck passed; Jest passed 127 suites and 1,199 tests; Android Expo export passed. Android prebuild succeeded. Native Kotlin compilation was unavailable because no Java runtime is installed. A real share from the Google Drive Android app remains unverified without a device or AVD.
