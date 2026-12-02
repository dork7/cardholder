# Cardholder open-issue sweep

Orca dispatch `ctx_06a6bec61f11` covers the open issues, independent fixes on branches, and the record of merged work and owner dependencies. The audited default branch was `origin/main` at `7c35499`.

## Codex

| Issue | Outcome |
| --- | --- |
| #27 | Already done. `47f193c` implemented the prototype component and entrance work before the Showcase redesign. |
| #47 | Already done. `8421a8e` fixed the first-tap tab regression. |
| #54 | Already done. `13aa49e` and `5254997` cover all-page PDF OCR and backfill. |
| #55 | Already done. `d24a4b8` added photo-quality warnings. Device calibration for glare and holograms is still recorded in the work log. |
| #61 | [PR #163](https://github.com/dork7/cardholder/pull/163). Reproduced the Fabric crash with a PDF and a new tag. With the fix, the editor closed and the saved PDF reopened through its new filter. |
| #67 | Blocked on the Showcase device pass in #74 and the production Notes gate in `1643ad2`. Should the Showcase release include the Notes tab? |
| #68 | Already done in code. `c61abd2` and `d411754` implement the shell and navigation. Production currently shows three tabs because `1643ad2` hides Notes. |
| #69 | Already done. Spaces persist for documents and notes. See `src/showcase/__tests__/library.test.ts`. |
| #71 | Already done. Home favorites and recent visits are part of the merged Showcase changes audited in #100. |
| #72 | Already done in code. Documents, Spaces and the Notes route are present. Production hides Notes through `1643ad2`. |
| #73 | Already done in code. The merged Showcase includes full-screen details and creation routes. Note creation requires the Notes flag. |
| #74 | [PR #162](https://github.com/dork7/cardholder/pull/162). Simulator audit, v1.23.2 upgrade and encrypted restore, and an iOS build fix. The work log records physical-device and gated Notes checks. |
| #76 | Covered by [PR #160](https://github.com/dork7/cardholder/pull/160) and [PR #161](https://github.com/dork7/cardholder/pull/161), following profile storage, editor, templates and QR already on main. The iOS widget is deferred by the parent issue. |
| #85 | [PR #160](https://github.com/dork7/cardholder/pull/160). The opted-in screen opened on a PIN-locked Android emulator before its first unlock after cold boot. |
| #86 | [PR #161](https://github.com/dork7/cardholder/pull/161), based on PR #160. Device checks verified per-profile fields, removal and backup restore. |
| #88 | Already done. `6bd5fa3` fixed Android incoming image sharing. |
| #89 | Already done. `61c4d4e` and `src/security/AppLockGate.tsx` hide the accessibility tree while locked, with a regression test. |
| #90 | Already done. `0c32d39` fixed the linker. The document details route retains it behind the Notes flag. |
| #98 | Already done. `4d41888` and `07fb37e` cover the E2E copy and layout findings. |
| #100 | [PR #148](https://github.com/dork7/cardholder/pull/148) documents the merged Showcase audit. Issue states were left as instructed. |
| #102 | Already done. `daaa3f3` implemented back and double-back exit behavior. |
| #103 | [PR #157](https://github.com/dork7/cardholder/pull/157) |
| #104 | [PR #141](https://github.com/dork7/cardholder/pull/141) |
| #105 | [PR #154](https://github.com/dork7/cardholder/pull/154) |
| #107 | [PR #151](https://github.com/dork7/cardholder/pull/151) |
| #108 | Already done. `f9798d5` added full-screen rotate, brightness, back handling and full-width controls. |
| #109 | [PR #143](https://github.com/dork7/cardholder/pull/143) |
| #110 | Blocked on identifying the gallery. `dac1534` removed Folders and `d411754` removed the Documents gallery. Which remaining screen should be hidden? |
| #111 | [PR #158](https://github.com/dork7/cardholder/pull/158), based on PR #145. |
| #112 | [PR #159](https://github.com/dork7/cardholder/pull/159), based on PR #158. |
| #113 | [PR #144](https://github.com/dork7/cardholder/pull/144) |
| #114 | [PR #146](https://github.com/dork7/cardholder/pull/146) |
| #115 | [PR #145](https://github.com/dork7/cardholder/pull/145) |
| #116 | Blocked on Play Console metrics and alert access. Can you configure the Android vitals crash and ANR alerts in Play Console? |
| #117 | [PR #150](https://github.com/dork7/cardholder/pull/150) |
| #118 | [PR #150](https://github.com/dork7/cardholder/pull/150). Known dependency violations are tracked in #149. |
| #119 | Blocked on selecting the release breadcrumb destination. Should warnings go to the planned Crashlytics integration in #120 or the existing on-device diagnostic report? |
| #120 | Blocked on owner Firebase project and release app configuration. Can you provision the Firebase Android app and provide its build configuration path? |
| #121 | [PR #155](https://github.com/dork7/cardholder/pull/155) ships the local diagnostic preview and share sheet. Crashlytics delivery depends on #120. |
| #122 | Blocked on configuring the Play consumable and license testing. Can you create the tip product and provide its product ID and test-account setup? |
| #123 | Already done. `a252db6` requests notification permission at reminder setup, with an explanation. |
| #124 | [PR #152](https://github.com/dork7/cardholder/pull/152) |
| #125 | Blocked on the Android OAuth setup in #126. Can you provision the consent screen and Android clients so the existing branch can be tested end to end? |
| #126 | Blocked on access to the Google Cloud and Play signing configuration. Can you create the consent screen and both Android OAuth clients for the debug and release signing fingerprints? |
| #127 | [PR #142](https://github.com/dork7/cardholder/pull/142) |
| #128 | Blocked on OAuth verification. Native auth exists at `44afb84` on `origin/feat/drive-backup`. Can you supply the OAuth client setup from #126 for an interactive and silent auth test? |
| #129 | Blocked on first-upload device verification. The flow exists at `a7f1500`. Can you provide a test account authorized for the OAuth project in #126? |
| #130 | Already implemented at `a7f1500` on unmerged `origin/feat/drive-backup`. Focused tests passed. Device validation requires #126. |
| #131 | Already implemented at `a7f1500` on unmerged `origin/feat/drive-backup`. Focused tests passed. Device validation requires #126. |
| #132 | Blocked on restore verification after reinstall. The flow exists at `a7f1500`. Can you provide a test account and a synthetic Drive backup created through #126? |
| #133 | Already implemented at `a7f1500` on unmerged `origin/feat/drive-backup`. Focused tests passed. Device validation requires #126. |
| #134 | Blocked on signed OAuth-capable hardware validation. Can you provide a signed test build and an authorized test account for the physical Android run? |
| #135 | Blocked on product decisions in the issue. Should search index the full card number or the last four digits, and should bank and currency use free text or lists? |
| #136 | [PR #156](https://github.com/dork7/cardholder/pull/156) |
| #137 | [PR #153](https://github.com/dork7/cardholder/pull/153) uses Android’s supported home-screen pin request. The lock-screen host, where available, uses its system picker. |
| #138 | [PR #140](https://github.com/dork7/cardholder/pull/140) |
| #139 | [PR #147](https://github.com/dork7/cardholder/pull/147) |
| #149 | Not started. New follow-up from #118 for measured Expo and React Native StrictMode violations. |

The existing Drive branch has no GitHub PR. The native and screen test suites on that branch passed 26 cases. It diverges from the current default and has an integration conflict in `app/import.tsx`.

All 23 PRs were clean against their declared bases at verification. The repository has no pull-request CI checks. Each PR records its local checks.

PRs #145 → #158 → #159 and PRs #160 → #161 are stacked. Independent branches can conflict once their common base changes. Pairwise integration reproduced conflicts in the backup service and card store between #147 and #154, in the Notes and Spaces routes and stores between #154 and #159, and in the import route between #147 and #161.

The patched Android build also opened Home and Spaces with the device's transition animation disabled. This followed the Showcase verification in PR #162.
