# Doc Keeper (Android): UI/UX audit

Issue: #239. Implementation of anything here is tracked separately in #240 and waits for the owner's approval.

- **Audited:** commit `bd595ea` on `main`, debug build on the Pixel 9 Pro emulator (Android 17, 1280×2856), plus a read-only pass over the source.
- **Date:** 2027-01-01.
- **Data:** only synthetic documents made for this audit ("SAMPLE NATIONAL ID", "SAMPLE HEALTH INSURANCE" and so on, each marked *SPECIMEN · NOT A REAL DOCUMENT*). No real user data was opened. Screenshots are in [`docs/qa/ui-ux-audit-2027-01-01/`](qa/ui-ux-audit-2027-01-01/).
- **Code:** no application code was changed.

Severity: **P0** critical (data loss or exposure), **P1** high, **P2** medium, **P3** low. Effort: **XS** under 1 h, **S** 1–3 h, **M** 3–8 h, **L** 1–3 days, **XL** over 3 days (all approximate). Verification: **Verified (runtime)** means it was seen on the emulator and screenshotted. **Verified (code)** means it was read in the source but not exercised. **Hypothesis** means it is suspected and needs a measurement or a test.

---

## 1. Executive summary

Doc Keeper is a calm, well-protected, local-first document keeper:
- The safety net is strong: delete goes to Recently deleted with an 8-second Undo, discard prompts, an ID-share warning, and app lock on request.
- The single-document editor is the best screen in the app. It read the synthetic ID's name, tag and expiry date correctly and labelled each one "Suggested from the photo".

The weak spots are where several documents come in at once, and where the user tries to find them again:

1. **Multiple files throws away what the app already read.** Five synthetic cards were added in one batch. Each had a printed expiry date, and the same reading found the date in the single editor. All five were saved with "No expiry date" and no tags, so no expiry reminders will fire (UX-01).
2. **Batch add runs no duplicate check and cannot pair a back with its front.** The ID's back became a separate document named "Sample National Id– Back" (UX-02).
3. **Search matches the app's own labels.** Searching "added" returned every document, and each snippet showed a 32-character internal reference (UX-03). The Details tab shows the same raw Markdown, asterisks and backticks included (UX-04).
4. **Some accessibility and consistency gaps were confirmed at runtime:**
   - Tab labels are cut to "Docu", "Space", "Settin" at 200% text (UX-05).
   - White on the orange primary button measures about 3.2:1 (UX-08).
   - There are two different search entry points on one screen (UX-07).
   - A finished batch drops the user on an empty "New document" form (UX-06).

**Overall score: 67 / 100, "Needs improvement"** (two categories provisional, see §3). None of the findings is P0. No data was lost or exposed in testing. The most serious losses are silent: expiry dates that the batch flow dropped, and duplicates it let in.

### Top 10 improvements

| # | ID | Improvement | Sev. | Effort |
|---|---|---|---|---|
| 1 | UX-01 | Keep the expiry date and suggested tags that Multiple files already reads, and show them in the review | P1 | M |
| 2 | UX-02 | Check for duplicates in Multiple files and share-in, and offer to merge a detected back with its front | P1 | L |
| 3 | UX-03 | Search only the document's own words (name, tags, read text), not Markdown labels or the reference ID; show clean snippets | P1 | S |
| 4 | UX-04 | Render Details as a readable field list (no raw Markdown or reference hash); keep Share sharing the document in both tabs | P1 | M |
| 5 | UX-05 | Make the tab bar survive 200% text (icon-only with labels for TalkBack, or a taller bar with wrapped labels) | P1 | S |
| 6 | UX-06 | After Multiple files saves, go to the saved documents with a snackbar, not a native alert over an empty form | P2 | S |
| 7 | UX-07 | One search: merge the header "Search library" screen and the inline Documents field | P2 | M |
| 8 | UX-08 | Bring primary-button label contrast to 4.5:1 (darker orange, or dark label on orange) and add it to the contrast test | P2 | S |
| 9 | UX-09 | Reorder and regroup Settings: Security first, the tip last, backups in one section; surface Recently deleted in Documents | P2 | M |
| 10 | UX-10 | Make "+" a clear choice (one document / several files / profile) instead of burying Multiple files inside the single-document form | P2 | S |

The prototype proposal in §15 covers items 1, 2, 3, 6 and 10 in one flow.

---

## 2. Application and architecture overview

| Area | What is there (verified in code) |
|---|---|
| Stack | Expo SDK 58, React Native 0.88, Expo Router (file routes in `app/`), Reanimated 4, Gesture Handler 3, `expo-image`, `expo-sqlite` |
| Storage | Encrypted SQLite rows and encrypted blob files; keys held by the keyring or secure vault (`src/crypto/`) |
| Navigation | One Stack. No real tab navigator: `src/ui/TabBar.tsx:60` draws a floating dark pill, and each root screen mounts it and switches with `router.replace`. The "+" FAB is part of the same bar. |
| Root tabs | Home (`app/index.tsx`), Documents (`app/documents.tsx`), Spaces (`app/spaces.tsx`), Settings (`app/settings.tsx`). Notes and People exist but are switched off (`src/config.ts:2,5`). |
| Other screens | Document viewer `app/card/[id].tsx`; editor `app/edit/[id].tsx`; Multiple files `app/batch-add.tsx`; `search.tsx`; `tags.tsx`; `recently-deleted.tsx`; backup screens (`export`, `import`, `verify-backup`, `auto-backup`, `drive-backup`); `emergency-info`; `privacy`; `feedback`; `tip`; `profile/[id]`; `profile/qr` |
| Overlays | Two sheet primitives with overlapping jobs (`src/ui/Sheet.tsx`, `src/ui/BottomSheet.tsx`), built into ActionSheet, ConfirmSheet, SortSheet, TagSheet, SpaceForm, MoveSelectionSheet and ShareWatermarkSheet. About 60 native `Alert.alert` calls are spread over roughly 25 files. |
| Import | System Photo Picker, then the uCrop cropper (`react-native-image-crop-picker`), camera, `expo-document-picker` for PDFs and images, share-in (`src/share/ShareInReceiver.tsx`), and Add from Drive |
| Reading | On-device text reading (`src/analysis/`) suggests a name, tags and expiry date; MRZ and payment-card detection |
| Theme | `src/ui/theme.ts`: cream, teal and orange palette with light and dark variants, `TYPE` scale, `RADIUS`. No spacing tokens. The user picks System, Light or Dark. |
| Privacy | Optional app lock (`expo-local-authentication`, re-locks after 30 s), recents thumbnail blanked (`plugins/recentsScreenshotTransform.js`), privacy shield on inactive, Recently deleted keeps items 30 days, Undo for 8 s (`src/app/undo.ts:4`) |

The app's real domain is **documents, not a photo gallery**. It has no albums, favourites grid, EXIF, or video. Where the issue's checklist covers gallery features the app does not have, this audit maps them to Doc Keeper's own concepts: Spaces for albums, Pinned for favourites, Tags for categories, Recently deleted for trash. It does not recommend building a gallery.

**Design-source drift (verified in code).** Three sources disagree:
- `.claude/skills/swiss-design` describes square corners, white paper, and no pills.
- `docs/design.md:116-143` describes the "Blue Accent · Showcase" look.
- The code (`src/ui/theme.ts:4`) implements cream, teal and orange, with pill buttons and large radii.

The audit judges the app that ships (the code). The owner should choose which source is canonical before Phase 3.

---

## 3. Overall UI/UX score

| Category | Weight | Score | Basis |
|---|---|---|---|
| Visual design | 15% | 72 | Runtime, light and dark |
| Usability | 20% | 66 | Runtime journeys 1, 2, 4, 5, 6, 9 |
| Navigation | 10% | 68 | Runtime plus code |
| Image (document) management | 15% | 62 | Runtime |
| Accessibility | 10% | 64 *(provisional)* | 200% text at runtime. TalkBack not driven; semantics read from code and the uiautomator tree only. |
| Performance | 10% | 70 *(provisional)* | 6 documents only. Nothing measured; large-library behaviour inferred from code. |
| Design consistency | 10% | 58 | Runtime plus code |
| Privacy experience | 5% | 78 | Code plus Settings at runtime. Lock and recents not exercised. |
| Error and state handling | 5% | 70 | Runtime empty, no-results and undo states; error paths from code |

**Weighted overall: 66.7, rounded to 67 ("Needs improvement").** No category was excluded, so the denominator is unchanged at 100%. Accessibility and performance are provisional and could move by ±10 once they are measured (§14).

---

## 4. Screen-by-screen evaluation

| Screen | Evidence | Works well | Problems |
|---|---|---|---|
| Home, empty (`app/index.tsx`) | [01](qa/ui-ux-audit-2027-01-01/01-home-empty.jpg) | Clear sections; private tone | First launch shows three empty panels. The only call to action, "Choose a space to add documents and notes", points at Spaces, not at the "+" (UX-11). Settings appears both as a header icon and as a tab. |
| Documents, empty | [02](qa/ui-ux-audit-2027-01-01/02-documents-empty.jpg) | A strong "Add your first document" hero that explains encryption | This better first-run message is on the second tab, not on Home (UX-11) |
| New document (`app/edit/[id].tsx`) | [03](qa/ui-ux-audit-2027-01-01/03-editor-new.jpg), [05](qa/ui-ux-audit-2027-01-01/05-editor-after-photo.jpg), [06](qa/ui-ux-audit-2027-01-01/06-editor-suggestions.jpg) | Good reading of name, tag and expiry, each labelled "Suggested from the photo"; a sticky footer | "Multiple files" and "Add profile" sit above the Front field of a single-document form (UX-10). It uses the native Material header while the root screens draw their own (UX-15). The system picker allows multi-select for a single Front (UX-10). The expiry shows as "Dec 31, 2029" while the card says 31/12/2029 (UX-19). The cropper is the third-party uCrop in orange and black ([04](qa/ui-ux-audit-2027-01-01/04-third-party-crop.jpg)). |
| Multiple files (`app/batch-add.tsx`) | [08](qa/ui-ux-audit-2027-01-01/08-multiple-files-entry.jpg), [09](qa/ui-ux-audit-2027-01-01/09-batch-review.jpg), [10](qa/ui-ux-audit-2027-01-01/10-batch-review-bottom.jpg), [12](qa/ui-ux-audit-2027-01-01/12-batch-saved.jpg), [13](qa/ui-ux-audit-2027-01-01/13-after-batch-returns-to-empty-editor.jpg) | Pager and strip, per-file crop, rotate and replace; names suggested | No expiry or tag suggestions (UX-01). Tags are a comma-separated text field, unlike the chips in the editor (UX-01). No duplicate check; the back is saved as its own document (UX-02). Eight stacked full-width buttons, and Save is not sticky (UX-12). The result is a native alert, then an empty editor (UX-06). |
| Documents list | [07](qa/ui-ux-audit-2027-01-01/07-after-save.jpg), [14](qa/ui-ux-audit-2027-01-01/14-documents-6.jpg), [29](qa/ui-ux-audit-2027-01-01/29-documents-dark.jpg) | Clean rows, one-time long-press tip, good dark mode | Two search entry points (UX-07). The sort chip takes a row of its own. The list is a `ScrollView` with `.map`, not virtualized (UX-16). |
| Selection mode | [23](qa/ui-ux-audit-2027-01-01/23-selection-mode.jpg), [24](qa/ui-ux-audit-2027-01-01/24-delete-undo.jpg) | Labelled six-action bar; Delete is last and red; Undo works | Selected rows show only a tint, with no check mark (UX-18). No "Select all". |
| Document viewer (`app/card/[id].tsx`) | [15](qa/ui-ux-audit-2027-01-01/15-viewer.jpg), [16](qa/ui-ux-audit-2027-01-01/16-viewer-more.jpg), [30](qa/ui-ux-audit-2027-01-01/30-viewer-dark.jpg) | Labelled actions (this fixes the 2026-11 review); Full screen is the clear primary; Edit and Delete are in More | "Close" repeats the back button (UX-17). The remove "×" on tag pills sits on the viewing surface. The Document/Details switch is below the header card, far from the content it switches. |
| Details tab | [17](qa/ui-ux-audit-2027-01-01/17-viewer-details.jpg) | Shows what was read, with "Read text again" | Raw Markdown (`# `, `**Expires:**`, backticks) and the internal reference hash (UX-04). On this tab Share sends the `.md` file instead of the document (`app/card/[id].tsx:194`). |
| Full screen | [18](qa/ui-ux-audit-2027-01-01/18-full-screen.jpg) | Dark, distraction-free; rotate and brightness; Back exits | "Hold to finish" is unusual. Back works, so it is low risk. |
| Search (`app/search.tsx`) | [20](qa/ui-ux-audit-2027-01-01/20-search-added.jpg), [21](qa/ui-ux-audit-2027-01-01/21-search-policy.jpg), [22](qa/ui-ux-audit-2027-01-01/22-search-none.jpg) | Finds words inside the read text ("policy" found the insurance card) | Label words match every document; snippets show internals; no thumbnails; no highlighting; "No matching items." offers no next step (UX-03, UX-07) |
| Spaces | [28](qa/ui-ux-audit-2027-01-01/28-spaces.jpg) | Colour-coded carousel; search within a space | Every row in the Personal space says "Personal space". Pin icons appear on these rows but not on Documents rows (UX-17). |
| Settings | [25](qa/ui-ux-audit-2027-01-01/25-settings.jpg), [26](qa/ui-ux-audit-2027-01-01/26-settings-backup.jpg) | Plain-language explanations; a stale-backup warning | "Buy me a coffee" comes second, above Security. Three separate backup entries. Every item is a full-width pill with no state. Recently deleted is only here. The Android copy says "Face ID" (UX-09). |
| Recently deleted | [27](qa/ui-ux-audit-2027-01-01/27-recently-deleted.jpg) | Days left, Restore, labelled per-row actions | None found |
| 200% text | [31](qa/ui-ux-audit-2027-01-01/31-home-font-200-tabs-truncated.jpg), [32](qa/ui-ux-audit-2027-01-01/32-viewer-font-200.jpg) | The body reflows without overlap | Tab labels are cut mid-word (UX-05). The viewer's footer takes about half the screen. |

---

## 5. Detailed issue register

Each entry lists its location (file:line), its screenshot evidence, the current behaviour, the problem, the user impact, the severity, the recommendation, the effort, the acceptance criteria, and the verification status.

### UX-01 · Multiple files drops the expiry date and tags it reads — P1 · M · Verified (runtime + code)
- **Where:** `src/share/batchImport.ts:223-256` (`saveBatch`); `app/batch-add.tsx:279`. Screenshots [09](qa/ui-ux-audit-2027-01-01/09-batch-review.jpg), [14](qa/ui-ux-audit-2027-01-01/14-documents-6.jpg), compared with the single editor in [06](qa/ui-ux-audit-2027-01-01/06-editor-suggestions.jpg).
- **Current:** `saveBatch` analyses every photo (`readImage`, line 243) but uses only the suggested name (line 245). `validateCardFields` receives no `expiry` and only the tags the user typed. Five synthetic cards with printed expiry dates were saved as "No expiry date", with no tags.
- **Problem and impact:** the faster path silently yields worse documents than the slow one. No expiry reminders are scheduled for them, and tag filters stay empty. This defeats a core promise of the app (expiry reminders) for anyone who imports in bulk.
- **Recommendation:** carry the analysis's `expiry` and `suggestedTag` into each `BatchItem`. Show them in the review with the existing "Suggested from the photo" hint. Replace the comma text field with the same tag chips the editor uses.
- **Acceptance:** importing the six synthetic cards through Multiple files gives the same name, tag and expiry as adding each one through the editor. The user can edit or clear each value before saving. Reminders are scheduled for the saved expiry dates.
- **Status (#240 phase 1):** Implemented. Each photo in Multiple files is read once in the review (one at a time, Save waits with "Checking documents…"). The read expiry and suggested tag fill the item with "Suggested from the photo"; the user can change or clear both. Tags use the editor's chips and "+ New" instead of the comma field. `saveBatch` saves the expiry, tags and `documentKey`, and the reminder-permission explanation runs when any saved item has an expiry; reminders are scheduled by the refresh that follows. Verified: Jest (`batchImport.test.ts`, `batchScreen.test.tsx`); emulator, five synthetic cards saved with "Expires Dec 25, 2032" and their tags; screenshots in [qa/phase-one](qa/phase-one/) (`ux01-*`), light, dark and 200% text.

### UX-02 · No duplicate check or front/back pairing in bulk paths — P1 · L · Verified (runtime + code)
- **Where:** `findDuplicate` is called only at `app/edit/[id].tsx:453`; `saveBatch` never calls it; share-in stages into the same batch flow (`src/share/ShareInReceiver.tsx:60`). Screenshots [09](qa/ui-ux-audit-2027-01-01/09-batch-review.jpg), [14](qa/ui-ux-audit-2027-01-01/14-documents-6.jpg).
- **Current:** the back of the already-saved synthetic ID was imported as a new document, "Sample National Id– Back" (note also the missing space before the dash). No warning appeared.
- **Impact:** the library fills with near-duplicates and orphan backs. At the counter the user has to find two documents.
- **Recommendation:**
  - In the review, flag an item that `findDuplicate` matches: "Looks like *Sample National Id*, already in Personal". Offer **Add as its back**, **Keep both**, or **Skip**.
  - Within one batch, offer the existing Merge for two photos whose read text names the same document.
  - Matching on `documentKey` needs `saveBatch` to compute it, as the editor does. Today it is set only for payment cards (line 250).
- **Acceptance:** importing the back of an existing ID shows the match before Save, and "Add as its back" leaves one document with a front and a back. Duplicates are never created silently.
- **Status (#240 phase 1):** Implemented. The review flags an item that matches a saved document (`findDuplicate` on `documentKey`, name and tags, plus the same name with a trailing "front"/"back" removed): "Looks like *name*, already in *space*." with **Add as its back**, **Keep both** and **Skip**. Save stops on an unresolved match. `saveBatch` re-checks against the library and against items saved earlier in the same batch, so a second matching item stays in review instead of being created. Add as its back updates the existing front (only when it has no back, is not a PDF, payment card or profile, and has not changed since). Two photos in a batch with the same key or read name show "The two photos may show the same document." beside the existing Merge. Share-in uses the same screen. Verified: Jest; emulator, importing the synthetic ID back showed the match, and Add as its back left one document with Front and Back (library still 5 documents); screenshots `ux02-*`.

### UX-03 · Search matches Markdown labels and leaks the reference ID — P1 · S · Verified (runtime + code)
- **Where:** `src/cards/documentSearch.ts:29` searches `cardMarkdown(card, folders)`, which contains the labels "Expires", "Reminders", "Tags", "Source", "Added", "Updated" and "Reference" (`src/strings.ts:299-309`). Screenshot [20](qa/ui-ux-audit-2027-01-01/20-search-added.jpg).
- **Current:** the query "added" returned all six documents. Each snippet read "…Source: Photo of the front Added: 2027-01-01 Updated: 2027-01-01 Reference: \`3417c7ba…\`".
- **Impact:** false positives grow with the library. Snippets are noisy and expose an internal identifier that means nothing to the user.
- **Recommendation:** build the search text from the name, tags, space, person, expiry (as a date) and the read text only. Show snippets from the read text, with the match highlighted.
- **Acceptance:** "added", "source" and "reference" return no results on the synthetic set. "policy" still finds the insurance card. No snippet contains a reference hash or Markdown syntax.
- **Status (#240 phase 1):** Implemented. Content search matches the name, tags, expiry date, space, folder, person, profile values, payment card details and the read text only; Markdown labels and the reference ID are not indexed. Library search snippets come from the read text, with the first match in bold and underlined. Verified: Jest (`documentSearch.test.ts`, `profileStore.test.ts`, `searchScreen.test.tsx`); emulator, "added", "source" and "reference" return "No matching items.", and "policy" finds Sample Health Insurance with a clean snippet; screenshots `ux03-*`, light, dark and 200% text.

### UX-04 · Details tab shows raw Markdown; Share changes meaning by tab — P1 · M · Verified (runtime + code)
- **Where:** `app/card/[id].tsx:530` (a plain `<Text>` of the Markdown) and `:194` (in Details, Share sends the `.md` file only). Screenshot [17](qa/ui-ux-audit-2027-01-01/17-viewer-details.jpg).
- **Current:** the user sees `# Sample National Id`, `- **Expires:** 2029-12-31` and the reference hash in a monospace box. Tapping Share on this tab sends a text file, not the document.
- **Impact:** the screen looks like debug output. A user who taps Share expecting to send their ID sends something else, with no warning. That is a mode error (Nielsen 4 and 5).
- **Recommendation:**
  - Render Details as labelled rows (Expires, Reminder, Tags, Added) followed by a "Text read from the document" block.
  - Move the reference ID behind a "Technical details" disclosure, or drop it.
  - Keep Share sending the document in both tabs, and make "Save details as text" the only path to the `.md` file.
- **Acceptance:** no Markdown syntax is visible anywhere in the UI. Share behaves the same in both tabs. TalkBack reads each field as a label and value pair.

### UX-05 · Tab labels truncate at 200% text — P1 · S · Verified (runtime)
- **Where:** `src/ui/TabBar.tsx:35-37, 101`. Screenshot [31](qa/ui-ux-audit-2027-01-01/31-home-font-200-tabs-truncated.jpg).
- **Current:** at system font scale 2.0 the labels read "Docu", "Space", "Settin". The bar also shrinks the visible content.
- **Impact:** low-vision users cannot read the primary navigation (WCAG 1.4.4; M3 says navigation labels must not truncate).
- **Recommendation:** above a font scale of about 1.5, show icons only and keep the labels as content descriptions. Or follow M3 guidance for large text and let labels wrap in a taller bar.
- **Acceptance:** at font scale 2.0 every tab is either fully labelled or icon-only with its TalkBack name intact, on a 360 dp-wide screen.
- **Status (#240 phase 1):** Implemented. At a font scale of 1.5 or more the tab bar shows icons only, at its normal height; each tab keeps its name for TalkBack. Verified: Jest (`TabBar.test.tsx`, 360 dp at scale 2.0); emulator at 200%, the bar shows four whole icons, and uiautomator reports the content descriptions Home, Documents, Spaces and Settings; screenshots `ux05-*`.

### UX-06 · After Multiple files: native alert, then an empty editor — P2 · S · Verified (runtime + code)
- **Where:** `app/batch-add.tsx:243-244` (`Alert.alert(summary); router.back()`), entered from the editor at `:211`. Screenshots [12](qa/ui-ux-audit-2027-01-01/12-batch-saved.jpg), [13](qa/ui-ux-audit-2027-01-01/13-after-batch-returns-to-empty-editor.jpg).
- **Current:** an unstyled system dialog says "Saved 5 documents." with "OK". Dismissing it leaves the user on a blank "New document" form, which they must close to see what they added.
- **Recommendation:** replace the editor with the Space (or Documents) filtered to the new items, and show a snackbar "Saved 5 documents to Personal · View". Report failures in place, with a retry.
- **Acceptance:** one tap after Save shows the saved documents, and no native alert appears on success.
- **Status (#240 phase 2):** Implemented. When every file saves, Multiple files closes itself and the editor beneath, and opens the Space holding the new documents. The top bar says "Saved 5 documents to Personal"; with one document it also offers **View**, which opens it. No system alert appears on success. Files that fail stay in the review with their error, and Save retries them. The bar is the existing Undo bar: a notice can now name its own action or have none (`src/app/undo.ts`). Verified: Jest (`batchScreen.test.tsx`, `UndoBar.test.tsx`). Not checked on the emulator, because it would not boot (see the phase 2 PR).

### UX-07 · Two (three) search surfaces — P2 · M · Verified (runtime + code)
- **Where:** the header icon opens `/search` (`app/search.tsx`). The inline field is at `app/documents.tsx:448-488`. Spaces has "Search this space", hard-coded at `app/spaces.tsx:132`. Screenshot [07](qa/ui-ux-audit-2027-01-01/07-after-save.jpg).
- **Current:** on Documents, a magnifier ("Search library") and a field ("Search documents") sit 80 dp apart. They produce different result layouts: rows with thumbnails inline, text-only rows in `/search`.
- **Impact:** the user has to learn which search does what (Nielsen 4). There is no filter or sort in `/search`.
- **Recommendation:** use a single search (an M3 search bar on Documents that expands into a full-screen search view) with thumbnail rows, tag and space filter chips, and recent searches. Drop the header magnifier on Documents. Keep the Home entry pointing at the same view.
- **Acceptance:** one search UI exists; results show a thumbnail, name, space and matched snippet; a filter by space is available.

### UX-08 · Primary button label contrast about 3.2:1 — P2 · S · Verified (code); ratio computed
- **Where:** `src/ui/Button.tsx:28` (label `#FFFFFF`) and `:85` (18 dp bold) on `COLORS.orange #F2643A` (`src/ui/theme.ts:8`). The same pair is used for the FAB and the dock action (`theme.ts:44, 58`). Screenshots [03](qa/ui-ux-audit-2027-01-01/03-editor-new.jpg), [15](qa/ui-ux-audit-2027-01-01/15-viewer.jpg).
- **Current:** computed contrast is 3.15:1. An 18 dp bold label is just under WCAG's "large text" threshold (14 pt bold ≈ 18.7 dp), so it needs 4.5:1. `src/ui/__tests__/theme.test.ts` does not appear to cover this pair. The button ignores `theme.onAccent`.
- **Recommendation:** darken the action colour to about `#C2410C` (≈5.2:1 with white), or use a dark label on the orange. Use `theme.onAction` in `Button`. Add the pair to the contrast test.
- **Acceptance:** every primary label passes 4.5:1 in light and dark themes, enforced by a unit test.
- **Status (#240 phase 2):** Implemented with the dark-label option: the brand orange stays, and its label is ink. A new `theme.onAction` (`#1B1F1D`, 5.28:1 on `#F2643A`) is used by primary buttons, the add button and the dock action, in light and dark. `theme.test.ts` and `Button.test.tsx` enforce 4.5:1. Verified on the emulator in light, dark and 200% text; screenshots `ux08-*` in [qa/phase-two](qa/phase-two/).

### UX-09 · Settings priorities and structure — P2 · M · Verified (runtime)
- **Where:** `app/settings.tsx:106-109` (the tip is section 2), `:153` (Recently deleted). Screenshots [25](qa/ui-ux-audit-2027-01-01/25-settings.jpg), [26](qa/ui-ux-audit-2027-01-01/26-settings-backup.jpg).
- **Current:**
  - The order is Appearance, **Buy me a coffee**, Security, Showing a document, Recently deleted, Backup (Export, Import, Verify, **Google Drive backup**, **Automatic backup**), Emergency info, App updates, Widget, Problems, About.
  - Every item is a full-width outlined pill, with no current state (for example whether Drive backup is on).
  - The Android app-lock copy says "Face ID" (`src/strings.ts:407`).
- **Impact:** security and backup, the things users need, sit below a tip jar. It is unclear which of the three backup buttons to use. Recovering a deleted document means knowing it is in Settings.
- **Recommendation:**
  - Order the sections: Security, Backup (one section with a status line: "Google Drive: on, last 2 h ago"), Showing a document, Appearance, Widget, Emergency info, Help and feedback, About, Support the developer.
  - Use M3 list rows (title, supporting text, trailing switch or chevron) instead of pill buttons.
  - Add a "Recently deleted" entry to the Documents overflow or footer.
  - Use platform-appropriate biometric wording.
- **Acceptance:** Security is the first section; each backup method shows its state; Recently deleted is reachable from Documents in 2 taps; no "Face ID" appears on Android.

### UX-10 · The add entry point hides Multiple files and Profile inside a single-document form — P2 · S · Verified (runtime + code)
- **Where:** the FAB always pushes `/edit/new` (`app/documents.tsx:435`, `app/index.tsx:109`, `app/spaces.tsx:167`). Buttons at `app/edit/[id].tsx:579-589`. Screenshot [03](qa/ui-ux-audit-2027-01-01/03-editor-new.jpg).
- **Current:** a form titled "New document" opens with "Multiple files" and "Add profile" as its first two controls. Picking a single Front opens a Photo Picker that allows several selections (only one is used).
- **Recommendation:** make "+" open a small M3 bottom sheet: **Photo or scan** (camera), **From photos** (the picker, where choosing several goes straight to the review), **PDF or file**, **Profile**. Or infer it: if the user picks more than one photo in the Front picker, continue into the review instead of discarding the rest.
- **Acceptance:** several photos can be added from "+" in 2 taps plus the picker. The single-document form no longer contains navigation to other flows.

### UX-11 · First launch has no clear first step on Home — P2 · S · Verified (runtime)
- **Where:** `app/index.tsx:92-106`. Screenshots [01](qa/ui-ux-audit-2027-01-01/01-home-empty.jpg), [02](qa/ui-ux-audit-2027-01-01/02-documents-empty.jpg).
- **Current:** Home opens on "Pin a document to keep it here", "Add or open a document to see it here" and "Choose a space to add documents and notes". The good "Add your first document" hero is on Documents.
- **Recommendation:** when the library is empty, show the Documents hero on Home (encryption message plus "Add your first document", which opens the add sheet from UX-10) and hide the empty Favourites and Recently visited panels.
- **Acceptance:** on a fresh install, Home has one primary action that starts the add flow.
- **Status (#240 phase 2):** Implemented. With no documents or notes, Home shows the Documents hero: "Add your first document", the encryption promise, and one primary **Add document** button that opens the add flow. The empty My favorites, Recently visited and Notes panels are hidden. Spaces stays, without "Choose a space…". The hero is now one component (`src/ui/EmptyLibrary.tsx`), shared with Documents. Verified: Jest (`home.test.tsx`). Not checked on the emulator, because it would not boot (see the phase 2 PR).

### UX-12 · Multiple files review is a long stack of equal-weight buttons — P2 · S · Verified (runtime)
- **Where:** `app/batch-add.tsx`. Screenshot [10](qa/ui-ux-audit-2027-01-01/10-batch-review-bottom.jpg).
- **Current:** there are eight full-width or pill buttons (Crop, Rotate, Take photo, Replace, Remove, Choose from Files, Choose from photo library, Apply settings to all files), then Save at the end of the scroll. The editor uses a sticky footer instead. "Apply settings to all files" does not say which settings.
- **Recommendation:**
  - Put per-file edits in an icon row on the preview (crop, rotate, replace, remove) with labels.
  - Put "Add more" in a single split control.
  - Use a sticky footer with "Save 5 documents".
  - Rename the apply button to "Use these tags for all 5".
- **Acceptance:** Save is always visible; a file's actions are grouped with its preview.

### UX-13 · Portrait lock outside the viewer — P2 · S · Verified (code)
- **Where:** `app/_layout.tsx:36` locks to portrait; only the viewer unlocks (`src/hooks/useAllowLandscape.ts`). `app.json` has `"orientation": "default"`.
- **Impact:** WCAG 1.3.4 Orientation. It affects users with mounted phones and tablets. This was also raised in the 2026-11-14 review.
- **Recommendation:** allow landscape on list, search and settings screens. The layouts are single-column and `maxWidth`-bounded already.
- **Acceptance:** every screen is usable in landscape at 360×800 and 800×1280 dp.

### UX-14 · App lock is off by default; the widget shows documents while locked — P2 · S · Verified (code + runtime Settings copy)
- **Where:** Settings copy at `src/strings.ts:407`; lock code at `src/security/`.
- **Current:** a library of identity documents opens without authentication by default. With the lock on, the home-screen widget still shows pinned names and previews, and the app says so.
- **Recommendation:** offer app lock once after the first document is saved ("Protect your documents with fingerprint or screen lock?"). When the lock is on, blur widget previews by default, with an opt-out.
- **Acceptance:** the first-save prompt appears once; a locked app's widget shows no legible document image unless the user opts in.

### UX-15 · Two header systems and several button shapes — P3 · M · Verified (runtime + code)
- Root screens draw a large custom title with round icon buttons. Editors, Search, Multiple files and Recently deleted use the native white Material top bar on a cream page ([03](qa/ui-ux-audit-2027-01-01/03-editor-new.jpg), [27](qa/ui-ux-audit-2027-01-01/27-recently-deleted.jpg)).
- On Documents, the appearance toggle is a rounded square between two circles ([07](qa/ui-ux-audit-2027-01-01/07-after-save.jpg)).
- About 360 literal padding and margin values, 31 literal `fontSize` values and 11 literal radii bypass tokens. Examples: `src/ui/Button.tsx:85`, `src/ui/Field.tsx:37-40`, `app/card/[id].tsx:570`, and a shadow colour left over from the blue theme at `app/documents.tsx:574`.
- **Recommendation:** see §9.
- **Status (#240 phase 3):** Implemented. Every stack screen now draws the app's own compact header (`src/ui/ScreenHeader.tsx`: round back button, title, on the page colour) instead of the native Material bar; root screens use its large variant, and the card viewer uses the compact one. The appearance toggle is now a 48 dp circle like its neighbours. Token migration: see §9. Verified: Jest (`ScreenHeader.test.tsx`, `homeScreen.test.tsx`). Not checked on the emulator, because it would not boot (see the phase 3 PR).

### UX-16 · Long lists are not virtualized; thumbnails are oversized; the image cache never evicts — P2 · M · Hypothesis (code only)
- **Where:**
  - `app/documents.tsx:304` and `src/ui/DocumentList.tsx:76,112` use `ScrollView` and `.map`.
  - Thumbnails are 1000 px wide (`src/config.ts:53`) but shown at 64×40 dp.
  - Decrypted thumbnails sit in a module-level `Map` with no eviction (`src/hooks/useCardImage.ts:6`). The comment calls them "small", but at 1000 px wide they are not.
- **Risk:** slow first render and memory growth with hundreds of documents. Nothing was measured: the test library had 6 documents.
- **Recommendation:** measure first (see §8). If confirmed, use `FlatList` with a fixed row height (`getItemLayout`), a 256 px list thumbnail, and an LRU cap on the decrypted thumbnail cache.
- **Acceptance:** with 500 synthetic documents, Documents shows first content in under 1 s on the emulator, and Java and native heap stay flat after scrolling the whole list twice.

### UX-17 · Redundant or inconsistent controls — P3 · S · Verified (runtime)
- The viewer has a "Close" button in addition to back ([15](qa/ui-ux-audit-2027-01-01/15-viewer.jpg)).
- Space rows repeat "Personal space" inside the Personal space ([28](qa/ui-ux-audit-2027-01-01/28-spaces.jpg)).
- Pin icons appear on Space and Home rows but not on Documents rows.
- Tag pills show a remove "×" on the viewing surface, where a mis-tap edits the document.
- **Status (#240 phase 2):** Partly implemented. Rows inside a Space no longer repeat "Personal space". The viewer's Close button, the pin icons on Documents rows, and the tag "×" in the viewer need a product decision, asked on [#240](https://github.com/dork7/cardholder/issues/240#issuecomment-8291476190), and are unchanged. Verified: Jest (`spaceSelection.test.tsx`). Not checked on the emulator, because it would not boot (see the phase 2 PR).

### UX-18 · Selection shown by tint only — P3 · XS · Verified (runtime)
- A selected row is a slightly darker beige ([23](qa/ui-ux-audit-2027-01-01/23-selection-mode.jpg)). TalkBack gets `selected` state (`src/ui/DocumentList.tsx:60`), but sighted users with low contrast sensitivity get only the tint (WCAG 1.4.1, 1.4.11).
- **Recommendation:** add a leading check circle in selection mode, and a "Select all" action.
- **Status (#240 phase 2):** Implemented. In selection mode each Documents row, pinned panel and Space row shows a leading circle: an outline when not chosen, filled with a check when chosen (`src/ui/SelectionMark.tsx`). The row keeps its `selected` state for TalkBack, so the mark is hidden from screen readers. "Select all" already existed per section (#234). Verified: Jest (`DocumentList.test.tsx`, `spaceSelection.test.tsx`). Not checked on the emulator, because it would not boot (see the phase 2 PR).

### UX-19 · Wording and format inconsistencies — P3 · S · Verified (runtime + code)
- The name suggestion title-cases acronyms ("Sample National **Id**") and drops a space ("Id– Back").
- Dates show in US format ("Dec 31, 2029") for documents printed as 31/12/2029.
- The a11y name "Quick share" differs from the label "Share", and "Full screen" differs from the older "Show to staff".
- "Pinned documents" differs from "My favorites" (`src/strings.ts:181` and `app/index.tsx:140`).
- "No matching items." uses "items", which the glossary tells the app to avoid.
- Strings are hard-coded outside `src/strings.ts`, for example at `app/spaces.tsx:125-142` and `app/index.tsx:76-140`.
- **Status (#240 phase 2):** Implemented, except dates.
  - Name suggestions keep common acronyms in capitals ("National ID"), and put a space on both sides of a dash that had a space on one side ("ID - Back"); `cardReading.test.ts`.
  - Share buttons are named "Share", matching their caption; "Quick share" stays the option's name in the share sheet and the privacy text. Button copy was already "Full screen"; "staff" is left only in internal names.
  - The Documents favorites view is titled "My favorites", as on Home and in `docs/design.md`.
  - Library search says "No matching documents or notes." ("No matching documents." when notes are off). A tag error no longer says "items".
  - The copy in `app/index.tsx` and `app/spaces.tsx` moved into `src/strings.ts`.
  - Dates: no change. `formatDate` already follows the phone's locale; the US format came from the emulator's en-US setting.
  - Verified by Jest (`cardReading.test.ts`, `searchScreen.test.tsx`, the screen tests). Not checked on the emulator, because it would not boot (see the phase 2 PR).

### UX-20 · Daily reminders for 14 days — P3 · XS · Hypothesis
- "A reminder every day from 14 days before it expires" (`src/strings.ts:244`) means up to 14 notifications per document. With a few documents expiring together, this risks notification fatigue and the user turning notifications off.
- Consider a reminder at 30 days, then 7 days, then on the day. Validate with users before changing.

### UX-21 · Predictive back disabled; double-tap zoom shares single tap — P3 · S · Hypothesis
- `app.json:23` has `"predictiveBackGestureEnabled": false`, so Android 14+ users get no back preview.
- In the viewer, single tap opens Full screen while double tap zooms (`src/ui/ZoomableImage.tsx:144-149`). The adb-driven double tap opened Full screen. The cause could be the test tool's timing, so this needs a manual check.

---

## 6. User journey analysis

Steps count user actions, including system screens. "n/a" means the feature does not exist in this app.

| # | Journey | Steps (observed) | Friction and failure points | Simplification |
|---|---|---|---|---|
| 1 | First launch | 0 (no onboarding) | Home is three empty panels, and the Spaces copy misdirects (UX-11). No lock offer (UX-14). | Empty-library hero on Home; lock offer after the first save |
| 2 | Import the first image | 6: + → Front box → pick → Done → crop ✓ → Add document | The third-party cropper ([04](qa/ui-ux-audit-2027-01-01/04-third-party-crop.jpg)) appears with no explanation. No success feedback beyond the list updating ([07](qa/ui-ux-audit-2027-01-01/07-after-save.jpg)). | A snackbar "Saved to Personal · View"; explain or skip the crop when auto-crop is confident |
| 3 | Create an album (Space) | Spaces or the editor → "New space" → name and colour → save | Not driven at runtime (code only) | — |
| 4 | Organize several images | 10 for 5 photos: + → Multiple files → photo library → pick ×5 → Done → Save → OK → Close | No expiry, tags or duplicate check (UX-01, UX-02); ends on an empty form (UX-06) | The prototype in §15: 6 steps, with metadata kept |
| 5 | Search for a document | 3: magnifier → type → tap | False positives and noisy snippets (UX-03); two search UIs (UX-07) | One search with clean snippets and filters |
| 6 | View and zoom | 2: tap row → pinch or double tap; Full screen 1 more | Double tap vs single tap (UX-21); Details mode changes Share (UX-04) | — |
| 7 | Move between Spaces | Long-press → Move → pick space (code: `MoveSelectionSheet`) | Not driven at runtime | — |
| 8 | Share | Viewer → Share → (ID warning) → system sheet | In Details, Share sends Markdown (UX-04) | Same Share in both tabs |
| 9 | Delete and recover | Delete: long-press → Delete (Undo 8 s). Recover after 8 s: Settings → scroll → Recently deleted → Restore (4+ steps) | Recovery lives in Settings (UX-09) | A Recently deleted entry on Documents |
| 10 | Private images | n/a: no private album; the whole library is private and locked by app lock | Lock is opt-in (UX-14) | — |

---

## 7. Accessibility findings

Based on runtime screenshots, the uiautomator tree, and code. **TalkBack was not driven, and no compliance is claimed.**

| Check | Result | Evidence |
|---|---|---|
| Touch targets ≥ 48 dp | Mostly met. Some controls are 44 dp: header icons (`documents.tsx:558`, `AppearanceToggle.tsx:43`), tag and chip rows (`TagChips.tsx:86`, `ChipRow.tsx:80`) and sheet close buttons. The image-remove cross is 36 dp + hitSlop 8 (`ImageField.tsx:134`). | Code |
| Text contrast | Body text passes (unit-tested). The primary button label fails (UX-08). | Code; computed |
| Content descriptions | Good: every control in the dumped trees had a label, and rows include expiry in their name | Runtime tree |
| Semantics | Selection state exposed (`DocumentList.tsx:60`); zoom has accessibility actions (`ZoomableImage.tsx:195-200`); lock cover is modal | Code |
| Dynamic type | Body text reflows at 200%; tab labels truncate (UX-05) | Runtime [31](qa/ui-ux-audit-2027-01-01/31-home-font-200-tabs-truncated.jpg), [32](qa/ui-ux-audit-2027-01-01/32-viewer-font-200.jpg) |
| Orientation | Locked to portrait (UX-13) | Code |
| Colour only | Selection tint (UX-18) | Runtime |
| Gesture alternatives | Long-press select has an accessibility action; pinch has zoom actions; "Hold to finish" has Back as an alternative | Code and runtime |
| Dialogs | A mix of native Alerts and custom sheets; custom sheets have labelled Cancel buttons | Runtime |
| Reduced motion | Honoured by the stack, the tab chip, zoom and buttons (`useReducedMotion`, 16 uses) | Code |

---

## 8. Performance findings

| Finding | Status |
|---|---|
| Lists not virtualized; 1000 px thumbnails for 64 dp rows; no eviction of decrypted thumbnails (UX-16) | **Hypothesis**: not measured |
| Batch save of 5 photos completed within about 8 s on the emulator, including reading | Observed, not profiled |
| Search is debounced 250 ms, and stage 2 builds Markdown for every document on each query (`documentSearch.ts:29`) | Hypothesis: may grow linearly with library size and read-text length |
| Cold start to the Home screen with Metro (debug) was not representative | Not measured; a release build is needed |

**How to measure:** seed 500 synthetic documents, then record:
- `adb shell am start -W` for startup on a release build;
- `dumpsys gfxinfo com.hamza.cardholder` after scrolling Documents;
- `dumpsys meminfo` before and after.

---

## 9. Design system recommendations

1. **Pick one canonical source** (Swiss skill, design.md Showcase, or the shipped cream/teal/orange) and update the other two to match. Until then, every contributor gets conflicting guidance.
   - **Status (#240 phase 3):** Skipped, needs the owner's choice; asked on [#240](https://github.com/dork7/cardholder/issues/240#issuecomment-8301069318). Meanwhile the shipped theme is the reference.
2. **Add spacing tokens** (`SPACE = {xs:4, sm:8, md:12, lg:16, xl:24, xxl:32}`) and migrate the about 360 literal values screen by screen.
   - **Status (#240 phase 3):** Implemented. `SPACE` (with `xxs: 2`) is in `theme.ts`; 288 on-scale padding, margin and gap literals in `app/` and `src/` now use it. 43 off-scale values (6, 10, 14, 18 and similar) stay literal on purpose, for optical alignment; moving them onto the scale would change layout and is left for screen-by-screen review with screenshots.
3. **Finish the type tokens:**
   - Replace the 31 literal `fontSize` values, including `Button.tsx:85` (18) and `Field.tsx:37-40`, with `TYPE` roles.
   - Add a `TYPE.button` role.
   - **Status (#240 phase 3):** Implemented. `TYPE.button` (18) and `TYPE.headline` (24) added; no literal `fontSize` is left except the profile card's own printed-card sizes, named in `CARD_TYPE` (`src/profiles/ProfileCard.tsx`). The viewer's Markdown text moved from 13 to `TYPE.caption` (12). Literal radii now use `RADIUS` (`none`, `xs`, `pill` added; circles use `pill`, 3 dp thumbnails use `xs`).
4. **Colour roles:**
   - Primary buttons should use `theme.onAction`, and the action colour should pass 4.5:1 with it (UX-08).
   - Remove the `#314570` leftover at `documents.tsx:574`.
   - **Status (#240 phase 3):** Implemented. `onAction` landed in phase 2; the `#314570` shadow on the Documents search field is now `SHADOW.soft` (flat, like every other surface).
5. **One header component** for all screens (custom large title on roots, a compact variant on pushed screens, the same back affordance), replacing the mix of native and custom headers.
   - **Status (#240 phase 3):** Implemented. `ScreenHeader` (large and compact) is the header for the root showcase screens, every Stack screen (through `screenOptions.header` in `app/_layout.tsx`) and the card viewer.
6. **One sheet primitive.** Merge `Sheet` and `BottomSheet`. Replace the remaining confirm-style native `Alert`s with `ConfirmSheet`, and success alerts with a snackbar component (the Undo bar is a good base).
   - **Status (#240 phase 3):** Implemented. `Sheet` is merged into `BottomSheet` (titled: header with Close and scrolling content; untitled: menus, tags, sort). Confirm-style `Alert.alert` calls now use `dialog.alert` (same arguments), drawn by `DialogHost` as a bottom sheet with the Cancel choice first; closing the sheet counts as Cancel. Success alerts (backup saved, Drive backup saved or switched, export done, clean restore) are a top snackbar via `notify`. Error-only alerts, and a restore that skipped some files, stay system alerts. Verified: Jest (`dialog.test.tsx`, `BottomSheet.test.tsx`, `BottomSheetKeyboard.test.tsx`, screen suites).
7. **List row component** (leading icon or thumbnail, title, supporting text, trailing control) for Settings, Spaces, Search and Documents.
   - **Status (#240 phase 3):** Implemented. `ListRow` (`src/ui/ListRow.tsx`: leading, title, supporting text, chevron or a separate trailing control, 56 dp minimum) is used by Documents rows, Space and Home rows (with Pin), Search results and the Settings links (which were secondary buttons). Verified: Jest (`ListRow.test.tsx`, `DocumentList.test.tsx`, `spaceSelection.test.tsx`, `searchScreen.test.tsx`, `settings` suites).

---

## 10. Competitor design pattern comparison

From general, documented knowledge of these apps' public behaviour. None were installed or inspected for this audit.

| Pattern | Google Photos / Samsung Gallery / Apple Photos / Aves / Ente | Doc Keeper today | Take-away |
|---|---|---|---|
| One search entry with suggestions and filters | Common to all | Two or three search UIs, no filters in `/search` | UX-07 |
| Multi-select with check marks and "Select all" | Standard | Tint only, no select all | UX-18 |
| Post-import confirmation as a snackbar with "View" | Google Photos, Ente | Native alert, then an empty form | UX-06 |
| Duplicate / near-duplicate suggestions | Samsung Gallery, Google Photos (suggestions) | Single editor only | UX-02 |
| Trash reachable from the library | All (Library or Albums tab) | Settings only | UX-09 |
| Locked / private folder with biometric entry | Google Photos Locked Folder, Samsung Secure Folder, Ente (whole app) | Whole-app lock, opt-in | Offer the lock after the first save (UX-14) |
| Info panel with readable metadata | All | Raw Markdown | UX-04 |

Do not copy the gallery chrome. Doc Keeper's strength is fast retrieval of a few important documents, not browsing thousands of photos.

---

## 11. Recommended screen improvements

- **Home:** the empty-library hero. Then Pinned, Recently visited and Spaces. Drop the duplicate Settings icon, because the tab exists.
- **Documents:** one M3 search bar; filter chips and sort on one row; a virtualized list; a "Recently deleted" entry at the end of the list.
- **Viewer:** a compact header (back, name, overflow). Picture first. Details as readable fields. One footer row (Share, Pin, More) plus Full screen. Remove "Close".
- **Add:** a choice sheet from "+" (UX-10). The single editor loses its "Multiple files" and "Add profile" buttons.
- **Multiple files:** see the prototype in §15.
- **Settings:** M3 list rows, Security first, one Backup section with status, the tip last.

---

## 12. Prioritized implementation roadmap

| Phase | Items | Why here |
|---|---|---|
| **1 · Critical fixes** | UX-01, UX-02, UX-03, UX-05 | Silent data loss (expiry and reminders), duplicate creation, broken search relevance, an a11y blocker in navigation |
| **2 · Quick wins** | UX-06, UX-08, UX-11, UX-18, UX-19, UX-17 | Each is S or XS and visible on first use |
| **3 · Design system** | §9 items 1–7, UX-15 | Tokens, one header, one sheet, list rows |
| **4 · Experience enhancement** | UX-04, UX-07, UX-09, UX-10, UX-12, UX-13, UX-14, UX-16 (after measuring) | Search, add flow, Settings, orientation, privacy defaults, performance |
| **5 · Premium polish** | UX-20, UX-21, a snackbar motion and shared-element transition from row to viewer (respecting reduced motion), branded crop screen | Refinement after the structure is right |

No phase is approved by this document. #240 implements only what the owner approves, in this order.

---

## 13. Testing limitations and unverified findings

- **Device:** one emulator (Pixel 9 Pro, Android 17), debug build served by Metro. No physical device, no release build, no small (360 dp) or tablet screen.
- **Not driven:**
  - TalkBack;
  - app lock and the biometric prompt;
  - Recents and privacy shield behaviour;
  - camera capture;
  - PDF import;
  - share-in;
  - Google Drive backup;
  - create/move Space;
  - landscape in the viewer;
  - offline, low-storage and corrupted-file states.
- **Library size:** 6 synthetic documents. Every large-collection finding (UX-16) is a hypothesis.
- **Timing:** adb-driven gestures can be mistimed, which is why UX-21's double-tap result is not claimed as a defect.
- **Debug-only prompt:** a "nearby devices" (local network) permission prompt appeared on first launch. It comes from React Native's debug manifest (`ACCESS_LOCAL_NETWORK`), so it is not a finding for release builds.
- **Competitors:** the comparison is from public knowledge, not hands-on inspection.
- **Earlier review:** the 2026-11-14 review (`design/ux-review-2026-11-14.md`) predates many changes. Where it overlaps this audit (portrait lock, labelled viewer actions), the current state was re-checked rather than assumed.

---

## 14. How the score could change

- Accessibility could rise to about 72 if a TalkBack pass finds no focus-order or announcement issues, or fall if it does.
- Performance is provisional until the 500-document measurement in §8 is run.

---

## 15. Prototype proposal: "Add a stack, keep what was read, find it again"

> **This is a proposal only. No code has been written.** "Today" describes existing behaviour verified above. "Proposed" describes new behaviour. All examples are synthetic.

**Addresses:** UX-01, UX-02, UX-03, UX-06, UX-10, UX-12; also UX-07 in part.

**Standards:** M3 bottom sheet, list items, filter chips, snackbar and search view; Nielsen 1 (status), 3 (control), 5 (error prevention), 6 (recognition); WCAG 2.2 AA targets and labels.

**Scenario:** Alex keeps the family's documents in the **Family** Space. They have just photographed four cards: a health-insurance card, a gym membership, and the front and back of a library card. Alex also wants to re-add the back of a national ID that is already saved.

### Walkthrough

1. **Family Space → "+"**
   - *Today:* opens the single "New document" form.
   - *Proposed:* opens a bottom sheet titled "Add to Family" with four labelled rows: **Take a photo**, **Choose photos**, **Choose a PDF or file**, **Profile**. The Space is preset from where the user came from.
2. **Choose photos → system Photo Picker (multi-select) → pick 5 → Done.** This step is unchanged.
3. **Review (proposed layout)**
   - The top shows "5 photos · Family", a horizontal strip with a status dot per file, and the current preview.
   - Under the preview, a compact icon row: Crop, Rotate, Replace, Remove, each with a label.
   - The **Fields** card shows Name, Tags (chips) and Expiry, each with "Suggested from the photo" when read. *Today the batch shows only Name, plus tags as comma text.*
   - **Match banners (proposed):**
     - On the ID back: "Looks like the back of *Sample National Id* (Personal)". Buttons: **Add as its back** · Keep separate · Skip.
     - On the two library-card photos: "These two look like one card". Buttons: **Merge as front and back** · Keep separate. This uses the existing Merge.
   - A **sticky footer** reads "Save 3 documents", and the count updates as items are merged or skipped.
4. **Save.**
   - A progress row shows "Saving 2 of 3…".
   - On success, the screen closes to the Family Space, filtered to "Just added" and showing three rows with thumbnails, tags and expiry.
   - A snackbar says "Saved 3 documents · 1 back added to Sample National Id · **View**".
   - If something fails, the row stays in the review with "Couldn't save · Retry". *Today the result is a native alert, then an empty editor.*
5. **Find it later.**
   - Tap the search bar on Documents to open the full-screen search view with filter chips (Space, Tag, Expiring soon).
   - Type "gold". One result: *Sample Health Insurance*, with a thumbnail, "Family · Expires 30 Jun 2027", and the snippet "…Network: Demo **Gold**…".
   - Typing "added" returns nothing. *Today it returns every document.*

### How to test the prototype

- **Build:** a throwaway interactive prototype (`prototypes/` HTML, or a feature-flagged route) using the existing synthetic images from this audit. It does not touch the store.
- **Participants:** five people, at least two aged 55+ and one who uses large text or TalkBack.
- **Tasks:**
  - (a) add the four photos to Family;
  - (b) attach the ID back to the existing ID;
  - (c) find the card whose network is "Gold".
- **Measures:**

  | Measure | Target |
  |---|---|
  | Task success | ≥ 4/5 each |
  | Steps for (a) | ≤ 7 |
  | Time for (a) | < 60 s |
  | Duplicates created | 0 |
  | Expiry retained | 3/3 |
  | Rating of the match banners on a 5-point clarity scale | ≥ 4 |
  | Search (c) | found in 1 query |

- **Automated checks** (if it becomes real code in #240): a unit test that `saveBatch` keeps the expiry and tags suggested from the photo; a duplicate-match test with a synthetic ID and its back; search tests for "added", "source", "reference" (expect 0) and "policy" (expect 1); a 200% font-scale screenshot of the review and the sheet; a TalkBack pass over the review.
- **Success criteria:** the targets above are met, and no participant ends up on an empty form or sees raw Markdown.
