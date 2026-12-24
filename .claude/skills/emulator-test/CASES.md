# Cases

Every case a run must cover, **in run order**: later sections reuse the documents, notes and folders earlier ones create. Each line reads `ID — case — how — expect`. Selectors are `ui.mjs` selectors (`id:` is the testID). `[manual]` cases cannot be driven from adb on a stock emulator: record them as `manual` with what a human must do, unless the run finds a way to drive them.

Pickers (photo, PDF, file, folder) are system UI: drive them through `ui.mjs screen` by visible text. The sample files are in a `DocKeeperTest` folder.

## E — Empty app (fresh install)
- E-01 — boot — launch after `pm clear` — "Opening your documents…" then the showcase home `id:showcase-home` (a debug build may first show Android's "nearby devices" / local-network prompt for Metro: allow it)
- E-02 — empty documents — `id:tab-documents` — `id:empty-state` "Add your first document"; no `id:search`, no view switcher
- E-03 — empty notes — `id:tab-notes` — "Keep your important notes here."
- E-04 — empty spaces — `link spaces` — Personal, Family, Home at "0 documents, 0 notes"; "No documents in this space yet."
- E-05 — empty tags / people / recently deleted — `link tags`, `link people`, `link recently-deleted` — `id:no-tags`, "Add a person…", `id:recently-deleted-empty`
- E-06 — settings defaults — `link settings` (or `id:open-settings`) — "0 of 10 free documents used", "Never backed up", `id:card-brightness-switch` on

## A — Add and edit documents
- A-01 — save with no front — `id:add-card` → `id:save-card` — "Add a photo of the front."
- A-02 — discard — type a name, `id:close-edit` — "Discard changes?"; "Keep editing" stays, "Discard" leaves
- A-03 — add photo front + back — `id:front-library` → pick ID front; `id:back-library` → pick back — both previews; "Suggested from the photo" when OCR fills fields
- A-04 — OCR never overwrites typed name — type a name first, then pick a photo — typed name kept
- A-05 — space — `id:assign-space-family` — chip selected and filled with the space's color, with no checkbox-like square in any chip; the saved document shows "Family space" on detail
- A-06 — tags — `id:tag-add` → `id:new-tag-name` "travel" → `id:new-tag-submit` — chip `id:tag-chip-travel` selected
- A-07 — bad tag name — 25+ chars — "Type a name of up to 24 characters."
- A-08 — 9th tag — add 9 tags — "Too many tags"
- A-09 — keyboard — focus `id:new-tag-name`, `id:person-name`, `id:remind-days` — each input and its submit button stay visible above the keyboard
- A-10 — person — `id:person-add` → `id:person-name` → `id:person-create` — chip selected
- A-11 — expiry + reminder — "Add expiry date" → pick a date 10 days out; `id:remind-7` — date shows with "Clear"; first save asks for notification permission (allow)
- A-12 — custom reminder bounds — `id:remind-custom` → `id:remind-days` 0 and 400 — "Type a number of days from 1 to 365."
- A-13 — shape and blur — `id:shape-vertical`, `id:preview-blurred` — selected state changes
- A-14 — save — `id:save-card` — back on home with the new row `id:row-*`; note its id for later deep links
- A-15 — photo quality — add a document with the blurry photo — "Check this photo"; "Keep anyway" saves, dismissing cancels
- A-16 — PDF attach — new document → `id:front-pdf` → pick the multi-page PDF — "Thumbnail" label, `id:pdf-pages`, page 2 set as back
- A-17 — PDF back toggle — `id:back-remove` then `id:pdf-back-page` — back removed, then restored
- A-18 — PDF errors — pick the password PDF, then the >10 MB PDF — "That PDF is password protected…", "That PDF is over 10 MB…"
- A-19 — photo replaces PDF — pick a photo for the front after A-16 — PDF page picker gone
- A-20 — duplicate — add a document with the same name and tag as an existing one — "Replace <name>?"; "Keep both" makes two, "Replace" keeps one in the same place
- A-21 — edit existing — `link edit/<id>`, change the name, `id:save-card` ("Save changes") — new name on home and detail
- A-22 — bad ids — `link card/xyz`, `link edit/xyz`, `link note/xyz` — "This document no longer exists." / "This note is no longer available."
- A-23 — take photo [manual] — `id:front-camera` — system camera; capture needs the emulator's virtual scene
- A-24 — merge two photos — New document → "Multiple files" → "Choose from photo library" → two photos → `id:batch-merge` — one picture with the first photo on top, `id:batch-item-1` gone; `id:batch-save` saves one document and search finds text from both photos. With one photo, three photos or a PDF in the review the button is not there

## H — Documents tab
Needs 3+ documents with tags, a person, one expiring within 30 days and one PDF. The list is on `id:tab-documents` (`link documents`); home is the showcase screen. Pinned documents move out of the list into `id:pinned-section`, so select them by `id:pinned-*`.
- H-01 — list — `link documents` — "All documents", "N documents", rows `id:row-*`; no view switcher
- H-02 — showcase home — `link ""` — `id:showcase-favorites` lists pinned documents; Recently visited lists opened ones, and a document just added comes first with "Added just now"; `id:space-carousel` shows document and note counts per space
- H-03 — space browse — `id:browse-space-personal` — the space's documents and notes; `id:space-search` narrows them
- H-04 — documents tip — first visit shows `id:documents-tip`; `id:documents-tip-dismiss` hides it for good
- H-05 — sort and filter — `id:sort-chip` → `id:sort-expiry`, `id:sort-added`, `id:filter-expiring` — order changes; only expiring documents; "Nothing expires in the next 30 days." when none
- H-06 — search title — `id:search` type part of a name — matching row only
- H-07 — search details text — type a word that only appears in a document's scanned text — it shows after a short pause
- H-08 — search PDF page 3+ — a word only on page 3 of the PDF — PDF document found
- H-09 — search punctuation — digits of a number printed with dashes — found
- H-10 — no match / clear — nonsense query; `desc:Clear search` — "No documents."; full list back
- H-11 — tag / person chips — `id:tag-chip-travel`, `id:person-filter-*`, `id:tag-chip-all`, `desc:Everyone` — list narrows each time and resets
- H-12 — pinned section — pin a document (D-08) and a note (N-07) — `id:pinned-section` with `id:pinned-*` and `id:pinned-note-*`
- H-13 — selection — `tap id:row-<id> --long` — `id:selection-bar` "1 selected"; `key back` clears it
- H-14 — batch pin / tag — select 2 → `id:selection-pin`; `id:selection-tags` → `id:tag-input` → `id:tag-sheet-apply` — both pinned, both tagged
- H-15 — batch read again — select 2 → `id:selection-recreate` — "Reading 1 of 2…", then "Read text again" alert
- H-16 — batch share ID — select an ID-tagged document → `id:selection-share` — "Share an ID?"; Share opens the share sheet (`key back` out)
- H-17 — batch delete + undo — select 2 → `id:selection-delete` — "Deleted 2 documents", `id:undo-button` restores both (the undo bar lasts only a few seconds: tap it straight away, screenshot after)
- H-18 — appearance — `id:appearance-toggle` ×3 — System → Light → Dark; screenshot each; survives a restart
- H-19 — backfill progress [manual] — needs documents saved without text; if `id:backfill-progress` shows, `id:backfill-cancel` hides it
- H-20 — header tooltip — `tap id:open-settings --long` (and `id:appearance-toggle`) — tooltip shows; the add FAB has none

## D — Document detail
- D-01 — open — tap a row — name, expiry label, tags; `id:card-expiry-alert` on the expiring one; "Belongs to …" with a person
- D-02 — details view — `id:view-details` — `id:card-markdown` has the scanned text; PDF shows text per page
- D-03 — remove tag + undo — `id:tag-*-remove` — "Removed tag …", `id:undo-button` puts it back
- D-04 — add tag — `id:add-tag` → sheet → apply — new pill
- D-05 — read text again — `id:recreate-markdown` — "Reading the document again…", then text back
- D-06 — linked note — on Details the note buttons sit inside the panel's own scroll: swipe inside `id:card-markdown` to reach them — `id:add-linked-note` → write → `id:note-done` — `id:linked-note-*` listed; `id:link-existing-note` → `id:link-note-*` links another
- D-07 — share ID warning — on an ID document `id:share-card` — "Share this ID?"; Cancel stays
- D-08 — pin — `id:pin-card` — label becomes "Unpin from home"
- D-09 — more sheet — `id:more-card` — `id:card-more-sheet` with `id:export-pdf`, `id:edit-card`, `id:delete-card`; `id:card-more-sheet-cancel` closes
- D-10 — export PDF — `id:export-pdf` — share sheet with a PDF
- D-11 — full screen — `id:show-to-staff` — `id:staff-view`; `key back` does nothing; tap `id:finish-staff` → "Press and hold to finish."; `tap id:finish-staff --long` exits
- D-12 — full screen PDF — on the PDF document — `id:pdf-pager`; swipe left inside the pager's bounds (`ui.mjs swipe` runs at mid-screen, below it) — next page
- D-13 — quick-action style link — `link card/<id>?show=1` — opens straight into full screen
- D-14 — landscape — `adb shell settings put system user_rotation 1` (with auto-rotate off: `accelerometer_rotation 0`) — header hidden, sides side by side; rotate back to 0
- D-15 — delete + undo — open the document from the Documents tab, `id:more-card` → `id:delete-card` — Documents with "Deleted <name>"; `id:undo-button` restores. Delete it again and leave it deleted for R-01

## N — Notes
- N-01 — new note — `id:tab-notes` → `id:add-note` → `id:showcase-add-note` → `id:note-title`, `id:note-body` — `id:note-status` "Saved on this device"
- N-02 — empty note discarded — `id:add-note` → `id:showcase-add-note` → `id:note-done` with nothing typed — no new row
- N-03 — checklist — body `- [ ] milk` — row has a checkbox; tapping it toggles
- N-04 — tags before text — on a new note tap a tag chip — "Write a title or note before adding tags."
- N-05 — link document — pick a document chip — the note shows on that document's details (D-06)
- N-06 — reminder — "Remind me" → time in the past — "Choose a date and time in the future."; a future time shows "Reminder: …" and "Remove reminder"
- N-07 — pin — `id:note-pin` — shows in the Documents tab's pinned section
- N-08 — share / copy — `id:note-share` → "Share this note?"; `id:note-copy` → "Copy this text?" → "Text copied"
- N-09 — search — `id:notes-search` — match; nonsense → "No notes match your search."
- N-10 — delete — `id:note-delete` — "Delete this note?" → Delete; row gone (no undo)

## F — Spaces, tags, people
- F-01 — assign a space — edit a document, `id:assign-space-home`, save — the Home space count goes up on `link spaces`
- F-02 — space search — `link spaces` → `id:browse-space-home` → `id:space-search` — narrows to matching documents and notes
- F-03 — note in a space — new note, `id:assign-space-family` — it shows under Family on `link spaces`
- F-04 — tags screen — `link settings` → `id:manage-tags` — rows "N documents · M notes"; `id:delete-tag-*` → "Delete “tag”?" → tag gone from documents
- F-05 — people — `id:manage-people` → `id:add-person` → blank → "Enter a name of up to 60 characters."; valid → row; `id:rename-person-*`; `id:delete-person-*` → "Remove X?" → Delete

## R — Recently deleted
- R-01 — list — `id:recently-deleted` — `id:deleted-*` with "30 days left"
- R-02 — restore — `id:restore-*` — back in the Documents list as it was (tags, space, pin)
- R-03 — delete now — `id:delete-now-*` → `id:confirm-sheet`; `id:confirm-cancel` keeps it; `id:confirm-action` erases it
- R-04 — empty all — delete two documents, then `id:recently-deleted-empty-all` → "Empty" — `id:recently-deleted-empty`

## S — Settings toggles
- S-01 — warn before sharing an ID off — `id:warn-id-share-switch` off, repeat D-07 — no alert, straight to share sheet; turn back on
- S-02 — full brightness off — `id:card-brightness-switch` off; open full screen — screen brightness stays as it was; turn back on
- S-03 — manage purchases — `id:manage-purchases` — `/paywall`
- S-04 — app updates after a check — after S-07 finds a version, `id:check-update` is replaced by `id:download-update`; restart the app to get it back
- S-05 — privacy — "Privacy policy" — `/privacy` text, and it names every network use (purchases, app updates, Google Drive backup)
- S-06 — problems — `id:no-crash` "No unexpected closes recorded."
- S-07 — check for updates — `id:check-update` — "Doc Keeper is up to date." or "Version X is available."; offline (`adb shell svc wifi disable; svc data disable`) → `id:update-failed`; re-enable network after. Absent on non-GitHub builds: record `blocked`

## B — Backup
- B-01 — export validation — Settings "Export backup" → `id:export-passphrase` "ab" → "Use at least 3 characters."; mismatch → "The passphrases don't match."
- B-02 — export save — matching passphrase → `id:export-run` → pick a folder: Documents (Android refuses the Download root), "Use this folder", Allow — "Saved DocKeeper-backup-….cardholder"; Settings shows "Last backup: …"
- B-03 — send instead — `id:export-send` — share sheet; last backup date unchanged
- B-04 — verify — "Verify backup" → `id:verify-pick` → the file → `id:verify-passphrase` → `id:verify-run` — `id:verify-summary` "Backup verified: …"; wrong passphrase → `id:verify-error`
- B-05 — import not a backup — "Import backup" → `id:import-pick` a PDF, type a passphrase, `id:import-unlock` — `id:import-error` "That file isn't a Doc Keeper backup."
- B-06 — import wrong passphrase — the backup, bad passphrase → `id:import-unlock` — "Wrong passphrase, or the file is damaged."
- B-07 — import merge — right passphrase → `id:import-summary` → "Merge with my data" — "Added 0 documents… Skipped …"
- B-08 — import replace — delete a document first, then "Replace my data" → "Replace all documents and notes?" → Replace — the deleted document is back
- B-09 — automatic backup — "Automatic backup" → `id:auto-weekly` → passphrases → `id:auto-enable` → pick a folder — "Automatic backup is on…"; `id:auto-disable` turns it off
- B-10 — Google Drive backup — `link drive-backup` → passphrase under 12 characters → "For Google Drive, use at least 12 characters."; a valid one → `id:drive-enable` opens Google sign-in; back out → `id:drive-status` "Google Drive backup is off." Uploading needs a Google account on the emulator; without one, stop at sign-in

## G — Google Drive backup [manual]
Needs an emulator with a **Google Play** system image signed in to a test account, a build whose signing SHA-1 has an Android OAuth client (#126), and the consent screen in production. Use a **release** build for the pre-release pass (#134), and repeat on one real phone. Without the OAuth setup, record each case as `blocked`. Check Drive at drive.google.com as the same account.
- G-01 — switch on — Settings `id:drive-backup` → `id:drive-passphrase` / `id:drive-confirm` (12+ characters; shorter → "For Google Drive, use at least 12 characters.") → `id:drive-enable` → account chooser → Allow — "Google Drive backup is on. Your first backup is in Drive."; a "Doc Keeper Backups" folder holds one `.cardholder` file; `id:drive-status` names the account
- G-02 — background on Wi-Fi — force the job (`adb shell cmd jobscheduler run -f com.hamza.cardholder <job id>`, ids from `adb shell dumpsys jobscheduler | grep cardholder`) on Wi-Fi — a new backup appears in Drive; "Last backup to Drive" updates
- G-03 — mobile data off — `id:drive-mobile-data` off, `adb shell svc wifi disable`, force the job — no upload; `id:drive-now` shows "Waiting for Wi-Fi. Allow mobile data to back up now."; re-enable Wi-Fi after
- G-04 — keep three — run `id:drive-now` until there are 4+ runs; upload any other file into the folder by hand first — only the newest 3 Doc Keeper backups remain; the hand-added file is untouched
- G-05 — access removed — myaccount.google.com → Security → Third-party connections → Doc Keeper → remove access, then `id:drive-now` — "Doc Keeper no longer has access to your Google Drive. Reconnect to keep backing up." with `id:drive-reconnect`; Reconnect → consent → next backup succeeds
- G-06 — folder deleted — delete "Doc Keeper Backups" in Drive (and empty Drive's bin), then `id:drive-now` — folder recreated with the new backup
- G-07 — restore after reinstall — `adb uninstall com.hamza.cardholder`, reinstall, Import `id:import-drive` → account → pick a backup (`id:import-drive-<file id>`) → passphrase — documents restored
- G-08 — turn off, keep — `id:drive-disable` → "Keep backups in Drive" — status "Google Drive backup is off."; files still in Drive
- G-09 — turn off, delete — switch on again, then `id:drive-disable` → "Delete them from Drive" — this setup's backups gone from the folder; backups an earlier setup kept with G-08 stay (ADR-0010). Restore right after turning off shows a connection error before consent (#175)
- G-10 — no Play services — emulator with a non-Play (AOSP) image — Settings has no "Google Drive backup" button; B-09 folder backup still works

## G2 — Readable Drive backup [manual]
Same needs as section G: a **Google Play** system image signed in to the Drive test account and a **release** build signed with the registered key. Start with Drive backup off and no "Doc Keeper Backups" folder in Drive. Check Drive in the emulator's Drive app or at drive.google.com as the same account. "Run" means `link drive-backup` → `id:drive-now` → "Backed up to Google Drive." Use synthetic documents only. Without the account, G2-01 stops at Google sign-in, G2-13 still runs, and the rest are `blocked`.
- G2-01 — set up readable folders — have a photo document with a front and back, a PDF document and a note in a Space; `link drive-backup` → `id:drive-mode-readable` → `id:drive-enable` → account → Allow — the warning "They are not encrypted: Google, and anyone who can get into your Google account, can open these documents." and no passphrase fields; then "Google Drive backup is on. Your documents and notes are in Drive."; Drive has `Doc Keeper Backups/<Space>/<document>/` with `front.jpg` and `back.jpg` or `<name>.pdf`, plus `details.json`, and `<Space>/Notes/<note>.md`
- G2-02 — same name twice — two documents called "Passport" in one Space, run — folders `Passport` and `Passport (2)`, each with its own files
- G2-03 — rename and move — rename a document (`id:edit-card` → `id:card-name`), move another to a different Space, rename a custom Space (`id:space-name` → `id:save-space`), run — the folders are renamed and moved in Drive, with no copies left under the old names
- G2-04 — delete — delete a document, run → its folder is still in Drive; Recently deleted `id:delete-now-*` → `id:confirm-action`, run — its folder is in Drive's bin
- G2-05 — changed in Drive — in Drive rename one mirrored file and delete another, run — both are back as the app has them; nothing changes in the app
- G2-06 — Add from Drive — put a PDF and a JPG in Drive outside the backup folder; `link batch-add` → `id:batch-drive` (only shown while readable backup is on) → pick both → choose a Space → `id:batch-save` — two new documents in that Space; after a run both are in the mirror and the originals are untouched
- G2-07 — share from the Drive app — Drive app → a PDF → Share / Send a copy → Doc Keeper — the "Multiple files" review with the file's name; `id:batch-save` → the document opens
- G2-08 — encrypted to readable — set up as in G-01, then `id:drive-switch` → `id:drive-switch-confirm` — "Drive backup now makes readable folders. Your encrypted backups are deleted from Drive."; the tree is in Drive and this setup's `.cardholder` files are gone
- G2-09 — readable to encrypted — `id:drive-switch` → `id:drive-switch-passphrase` / `id:drive-switch-confirmation` (12+ characters) → `id:drive-switch-confirm` — "Drive backup now makes an encrypted file. The readable folders are in Drive's trash."; one `.cardholder` file in Drive
- G2-10 — restore after reinstall — with readable backup on and a tag, a note and a custom Space in it, `adb uninstall com.hamza.cardholder`, reinstall, `link import` → `id:import-drive` → account → `id:import-drive-readable` — documents, notes, tags and Spaces are back
- G2-11 — turn off, keep — `id:drive-disable` → "Keep backups in Drive" — "Google Drive backup is off."; the tree is still in Drive
- G2-12 — turn off, remove — set up again, then `id:drive-disable` → "Delete them from Drive" — the folders this setup made are in Drive's bin
- G2-13 — HEIC — in the Files app long-press a `.heic` photo → Share → Doc Keeper → `id:batch-save` ("Check this photo" → "Keep anyway" if asked) — a photo document that shows the picture and, on an image with Play services, its text under `id:view-details`. Needs no account. A plain `am start … SEND` with a media uri gives the app no read grant and shows "Couldn’t open the file."

## X — Ways in from outside the app
- X-01 — quick actions — `adb shell cmd shortcut get-shortcuts --user 0 com.hamza.cardholder` lists "New note", "Add document", "Show <pinned name>"; launch one by long-pressing the launcher icon (the Pixel launcher's app drawer may not open from adb: then record `manual`) — target screen opens
- X-02 — share in one image — `adb shell am start -a android.intent.action.SEND -t image/jpeg --eu android.intent.extra.STREAM content://media/external/images/media/<id> com.hamza.cardholder` (find ids with `adb shell content query --uri content://media/external/images/media --projection _id:_display_name`) — crop UI, then New document with that front
- X-03 — share in two images — `SEND_MULTIPLE` with two streams — front and back filled
- X-04 — share in a PDF — `SEND` `-t application/pdf` with a Downloads file uri — New document with the PDF
- X-05 — share in three images — `SEND_MULTIPLE` ×3 — "Share one photo for the front, two for the front and back, or one PDF."
- X-06 — share in text — `am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'hello' com.hamza.cardholder` — `/note/new` with "hello"
- X-07 — process text — `am start -a android.intent.action.PROCESS_TEXT -t text/plain --es android.intent.extra.PROCESS_TEXT 'hello' com.hamza.cardholder` — new note with the text
- X-08 — widget [manual] — add "Pinned cards" widget to the launcher — pinned documents, "+" opens Add; with app lock on "Locked. Tap to open."
- X-10 — widget "+" with the app closed (needs X-08's widget) — swipe the app away, tap "+", then Close; repeat and save a photo; then open the app, go Home, `adb shell am kill com.hamza.cardholder`, tap "+" — New document opens every time; Close and saving both return to Home
- X-09 — expiry reminder [manual] — needs the clock moved to 09:00 on a reminder day (`adb root` + `adb shell date`, only on non-Play images) — "<name> expires in N days"; tap opens the document

## L — App lock
Needs a screen lock: `adb shell locksettings set-pin 1111` is enough; the system prompt then asks for the PIN (type `1111`, `key enter`). A fingerprint (enrol in Settings › Security with `adb -e emu finger touch 1`) is optional. Waits over the 2-minute tool limit, like L-06, run as a background command.
- L-01 — no device lock — before setting the PIN, `id:app-lock-switch` — "Set a passcode, Face ID or fingerprint on this phone first…"
- L-02 — turn on — `id:app-lock-switch` → PIN (or `adb -e emu finger touch 1`) — switch on
- L-03 — cold start locked — `am force-stop`, relaunch — `id:app-lock` "Doc Keeper is locked" under the "Unlock Doc Keeper" prompt; PIN or fingerprint → the app
- L-04 — cancel unlock — relaunch, `key back` on the prompt — cover stays; `id:unlock` asks again
- L-05 — short background — `key home`, return within 10 s — no lock
- L-06 — long background — `key home`, wait 35 s, return — locked
- L-07 — share in while locked — X-06 while locked, both cold (after force-stop) and warm (after L-06) — the note opens only after unlock, with the text
- L-08 — turn off — `id:app-lock-switch` → PIN or fingerprint — off; then `adb shell locksettings clear --old 1111`

## P — Free limit and paywall
Run last: it needs 10 documents. Import a backup holding 10+ or add plain photos quickly.
- P-01 — counter — Settings — "10 of 10 free documents used"
- P-02 — FAB at limit — `id:add-card` — `/paywall` "Unlimited documents"
- P-03 — save at limit — `link edit/new`, add a photo, `id:save-card` — paywall
- P-04 — restore at limit — `id:restore-*` in Recently deleted — paywall
- P-05 — share in at limit — X-02 — paywall
- P-06 — store — `id:purchase-price` — `id:purchase-message` "Purchases need a supported app store…" on emulators without Play; with Play, "Unlock for <price>". Never complete a purchase
- P-07 — restore purchases — `id:restore-purchases` — "No previous purchase was found…" or store message
- P-08 — existing documents still usable — open and edit one at the limit — saves fine

## C — Crash and boot errors [manual]
- C-01 — JS error screen — needs a thrown render error — "Something went wrong" with `id:crash-retry`, `id:crash-report`
- C-02 — crash prompt — after C-01 or any native crash, relaunch — "Doc Keeper closed unexpectedly" with Not now / Send report
- C-03 — orphaned keys — needs the key in secure storage removed (`run-as com.hamza.cardholder` on a debug build) — "These documents can't be opened" with "Import backup" / "Start fresh"
- C-04 — storage full — "Your phone is out of storage…" on save
