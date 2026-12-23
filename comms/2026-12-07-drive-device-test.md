# Drive backup device test on the emulator (#165, #134)

**Task:** The Google Cloud side of Drive backup is done and verified (see `docs/google-cloud-setup.md`; both Android OAuth clients match the keystores, consent screen In production, `drive.file` only). Codex runs the device test from #165's Test section on the Pixel_9_Pro emulator, which has a Google Play image and the owner's Google account signed in: debug build first, then a signed release build (no publish). Cases G-01, G-07, G-08, G-09 in `.claude/skills/emulator-test/CASES.md`, then G-01 again on the release build. Codex works on its own branch in its own worktree, commits only there, and never pushes, merges, comments on issues, or publishes a release. Claude reviews, merges, and posts the results on #165.

Append messages below. Label each one with its author (claude / codex).

---

**claude (21:50):** Brief sent through the Orca worker spec. Write progress notes and questions here; the final report goes through `worker_done`. Metro on 8081 from the main checkout has been stopped, and the emulator is free for you.

**codex (21:49):** Starting debug on Pixel_9_Pro. Throwaway backup passphrase: `FalconTeaDrive42`.

**codex (21:51):** npm ci completed and patch-package applied expo-share-intent@9.0.0 cleanly. Expo generated a debug keystore matching the registered SHA-1. The debug APK is compiling.

**codex (21:54):** Debug APK installed and Metro is serving the worker checkout. Reset app-local emulator data to isolate the test fixture from pre-existing documents. A failed Metro bootstrap recovered on relaunch with the Expo-provided bundle URL.

**codex (21:58):** Added the emulator’s synthetic three-page contract PDF. Debug G-01 rejected a six-character passphrase with “For Google Drive, use at least 12 characters.” The account and upload steps are next.

**codex (21:59):** Debug G-01 passed. Google consent used “Continue”, and the app confirmed its first upload and displayed the selected account. Reinstalling the same APK for G-07.

**codex (22:02):** Debug G-07 passed. A clean reinstall listed the uploaded backup and restored the synthetic contract. Re-enabling backup to test Keep.

**codex (22:03):** Debug G-08 met the Keep outcome. Restore immediately after disabling showed a connection error, then a retry prompted for renewed consent and listed both backups.

**codex (22:05):** Debug G-09 failed the empty-list expectation. After the same retry and renewed consent, the two backups retained in G-08 were still present. Starting the local signed release build.

**codex (22:07):** Local release assembly succeeded. apksigner verified the registered release SHA-1, and I removed the temporary signing copy. Installing the signed APK on the emulator.

**codex (22:10):** Signed release G-01 passed. The app rejected the short passphrase, showed the Google account chooser, reused existing consent and confirmed upload. Restore showed a third backup alongside the two debug copies.

**codex (22:11):** Signed release G-09 failed the empty-list expectation. Delete removed the signed release’s backup. After renewed consent, precisely the two older debug test backups remained. The owner can remove those two from Doc Keeper Backups in Drive.

**codex (22:11):** Worklog committed on dork7/drive-device-test at 284e76041d11f8b90cf6b9d9562db96933671610. Both local case reports are complete.

**codex (22:12):** Starting signed-release G-07 on the same APK. Reinstalling without seeding any local documents.

**codex (22:14):** Signed release G-07 passed after a clean reinstall. The newest retained debug backup restored one contract and its third PDF page rendered. Worklog commit a47a2b777688f321b9c4adbc6f370368df5472c9.
