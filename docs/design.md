# Doc Keeper — v1 Design

Status: agreed 2026-10-19 (design grilling session). This is the source of truth for v1 scope; the implementation plan in `docs/superpowers/plans/` argues from it.

## What it is

A public iOS + Android app (Expo) that stores **image-based** cards — ID, insurance, membership, loyalty — and gets one on screen fast at a counter.

- No barcodes. Cards are photos (front, optional back).
- No Doc Keeper accounts. Network traffic comes from the app stores' purchase flow, Android update checks and downloads the user starts in Settings, and Google Drive backup after the user enables it in a supported build ([ADR 0010](adr/0010-automatic-backup-to-the-users-own-google-drive.md)). A crash report is mail or a share the user sends from Settings; Firebase Crashlytics, once added, sends only after the user opts in (see Problems below).
- Target gap: physical cards with no barcode (ID, insurance, membership) that Apple/Google Wallet don't cover.

## Cards

| Field | Rules |
|---|---|
| Name | required, trimmed, 1–60 chars |
| Front image | required |
| Back image | optional |
| Tags | The groups a card is in: optional, up to 8 per card, each up to 24 characters; repeats ignoring case are dropped. There are no separate categories — a card saved (or backed up) with one has it as its first tag; the old "Other" becomes no tag. ID, Insurance and Membership are offered to start with; any other is typed. On the edit screen the tags in use and the starters are chips, any number can be on, and **+ New** types another (a name matching an existing tag, ignoring case, picks it); reading the photo suggests one (the document's type, e.g. Residency, else ID / Insurance / Membership). On the card's screen they are pills under the name: **+ Tag** there, or **Add tags** on a selection in Documents, opens a sheet to pick any number and type new ones, then adds them all at once (if any card would go over 8, nothing changes and the sheet says so). Each tag pill has a × button ("Remove tag <tag>", 44 pt): one tap takes that tag off that card at once, with no dialog, and the card's screen shows the **Undo** bar, "Removed tag <tag> · Undo"; Undo puts the tag back where it was and keeps any other tag changes made meanwhile; if the card has reached 8 tags meanwhile, Undo leaves it as it is and says so (`src/cards/removeTagWithUndo.ts`). **Settings → Tags** lists every tag used by a document or note, with both counts; deleting one takes it off both, after asking. A card with no name goes by its first tag ("Document" without one). A card tagged ID asks before it is shared. Tags are searchable through document Details (.md). |
| Card number | optional, typed (e.g. to read out over the phone) |
| Expiry date | optional, a calendar date |

- Images come from the photo library or the **phone's own camera app**. There is no in-app camera or viewfinder, so the app never asks for camera permission (`android.permission.CAMERA` stays blocked). Ways in:
  - **Pick from the library** on the add/edit screen.
  - **Take photo** (Android) on the add/edit screen, for the Front and the Back: it opens the phone's camera app through the system image-capture intent (`modules/photo-capture`), which needs no permission while the app declares none. The photo is written to the app's cache through a file provider, goes through the same crop and reading as a library or shared photo, and the plaintext file is deleted as soon as it is used. Cancelling the camera or the crop leaves the form as it was. Not on iPhone (the camera there needs a permission prompt), so the button is hidden; it is also hidden when no camera app is installed.
  - **Use a PDF** on the add/edit screen, for documents issued as PDFs (digital insurance cards, e-IDs, policies). The whole PDF is kept, encrypted like the photos; nothing is cropped or extracted from it. One page, the **thumbnail page** (page 1 unless the user picks another from a row of page previews), is rendered on the device (PDFKit on iOS, `PdfRenderer` on Android, in `modules/card-pdf`) and stands in as the card's front picture on the home screen; every PDF page is read on-device for search and Details (.md). The PDF's second page, when it has one, becomes the card's back until removed. The card view shows every page, swiped sideways and pinch-zoomable; Share sends the PDF itself; backups carry it. Sending to another phone over QR codes carries only the thumbnail page, as a photo card. A photo chosen for the front turns the card back into a photo card. Password-protected PDFs and PDFs over 10 MB are refused with a short message.
  - **Share to Doc Keeper** from Photos, Files or any app via the system share sheet (Android; not yet on iPhone, where it needs a share extension). One shared image opens the add-card screen with it as the front; two images become front and back, in the order shared; one shared PDF becomes a PDF document; anything else (three or more images, several PDFs, other files) is refused with a short message. With app lock on, the share waits until the phone's lock says yes. The shared copies are plaintext in the cache folder and are deleted as soon as they are used (`src/share/`). Shared files enter the editor without a document-count check.
  - **Merge into one** in Multiple files, when the review holds exactly two photos: the first goes on top of the second at the same width, within the usual photo size, and the result is one picture that can still be named, tagged, cropped and turned. It is optional. Text and search come from the merged picture. Payment numbers are looked for on both photos before they are merged, because merging can make small print unreadable, and one found there is confirmed when saving as usual.
- Every image goes through a **freeform crop** before it is saved.
- Every field and image is editable after saving.
- Leaving the add/edit screen with unsaved changes (Close, back, or swiping it down) asks **Discard changes?** first; saving or deleting leaves without asking. A Save blocked by an error scrolls the form to the first one.
- Delete moves the card to **Recently deleted**. This holds for every way to delete: the card's screen, its edit screen and a selection in Documents. From the card's screen and its edit screen there is no dialog: the card goes at once, the app returns home, and an **Undo** bar above the action bar says "Deleted <name> · Undo" for 5 seconds; Undo restores the card exactly as it was. A selection in Documents goes the same way: no dialog, selection ends, and the bar says "Deleted N documents · Undo"; one Undo restores every one. Any that couldn't be deleted are counted in an alert, and only the rest are offered. One removal is offered at a time (a second replaces the first), and leaving the app ends the offer; the card is still in Recently deleted either way (`src/app/undo.ts`, `src/ui/UndoBar.tsx`). The bar's message is a live region and Undo is a labelled button. A deleted card stays encrypted, photos and PDF included, and is left out of home, search, pinned documents, the widget, reminders, quick actions, the duplicate check, backups. **Settings → Recently deleted (N)** lists them, most recently deleted first, each with its thumbnail, name and days left, and **Restore** puts one back exactly as it was (photos or PDF, Document text, tags, pin, expiry and reminder). A card is erased, files and all, once 30 days have passed since it was deleted: checked when the app starts and when it comes back to the foreground, never in the background. **Delete now**, set apart below a rule under each row's Restore, erases that card, files and all, and **Empty** (below the list, shown only when it has something) erases every one; both ask for confirmation first, since erasing can't be undone. When the list is empty it says deleted cards are kept for 30 days. Each row reads its name and days left to screen readers, and Restore and Delete now are labelled with the card's name. Restoring a backup keeps Recently deleted documents unless the user selects a matching document for replacement. The deletion time is a plaintext column beside the pin and the dates (ADR 0003).
- Expiry reminders: **a local notification every day at 09:00**, from a per-card number of days before the expiry date (**14 by default**, 1–365, set under the expiry date on the edit screen) through the expiry day itself. They stop once the card expires, or move when its date is changed (renewed). Notification permission is requested **only the first time the user saves a card with an expiry date**, never at launch.

## Notes

Standalone notes live in **Notes**, reached from the home screen. Each has an optional title and a
plain-text body; either can stand alone. Text saves automatically on the device, encrypted with the
existing vault. Leaving the editor flushes pending changes; a failed save keeps the editor open with
its text and a retry action. Blank notes are discarded on exit, allowing content to be replaced while
editing without losing the note's identity.

Pinned notes appear first; each group is ordered by its most recent content edit. Pinning does not
change that timestamp. Search matches titles and bodies ignoring case. Permanent deletion asks for
confirmation. Notes use the existing app lock and have no product count limit or effect on document
slots. They have no attachments. Notes can be tagged with the same tags as documents, linked to one document, shared as text, and given a local reminder. The note survives deletion of its linked document; the link is cleared.

The passphrase-encrypted backup includes notes, tags, document links, reminders, pin status and timestamps. Restore adds new notes. When a note already exists, restore keeps the local copy unless the user selects it for replacement and confirms. An older backup without notes keeps the existing notes.
The complete feature specification and delivery tickets are in GitHub issue #2.

## Tags and people

Tags group documents and notes. A document may also belong to one person, whose profile is managed in Settings → People. Person names are sealed on device and carried in encrypted backups. Notes have no person; they may instead link to one document. Documents filters by person, and Show mode and expiry reminders name the person when one is assigned. Removing a person leaves their documents unassigned. Older folder assignments become tags when the app opens or an older backup is imported (ADR 0009).

## Speed at the counter (≤ 2 taps from an unlocked home screen)

**Home** opens with My favorites, Recently visited, Notes and Spaces. Favorites shows the documents the user pinned, in pin order. Recently visited shows the three newest visits recorded on this device; adding a document counts as its first visit, so it leads the list at once. Recent tags offers up to three tags last added to a document or used to filter Documents, newest first; tapping one opens Documents filtered by it, and the section is hidden when no document has a recently used tag. Notes previews the two latest edits. Space cards show both document and note counts.

The floating bar has **Home**, **Documents**, **Notes**, and **Spaces**. The Add button opens a choice between a document and a note. Settings remains available from the main screens. Details and editors are full-screen and omit the bottom bar.

**Documents** opens as a list. Search matches names, tags and text read from photos and every PDF page after 250 ms without typing. Reference numbers can match without spaces or dashes. Tag and person filters narrow the library. The list remembers its sort and expiry filter. Long-press a document to start a bulk selection. Favorites and Recently visited link from Home into filtered document lists.

**Spaces** groups documents and notes in Personal, Family, Home, or Travel. Existing entries appear in Personal until reassigned. A space is independent of tags, people, and document links. Assignments are sealed with each record and included in encrypted backups. Visit history and recent tags stay on the device and are cleared when a backup replaces the library.

Tap a card → **counter view**:

- Full-screen.
- Brightness to maximum; restored on exit and when the app is backgrounded. A **Full brightness** switch in Settings (on by default) turns this off.
- Screen kept awake.
- Front and back shown together, one above the other, when a back exists.
- Pinch to zoom.
- Landscape when the image is wider than tall, so the card fills the screen.

## Security & privacy

- **No app lock.** The phone's own lock is the protection.
- Card images and all card fields are **AES-256-GCM encrypted at rest**. The key is random, **device-only**, and stored in the Keychain/Keystore via `expo-secure-store`.
- Card data is **excluded from iCloud/Google device backups** (see Implementation notes for how this is achieved per platform).
- The app is **blurred in the app switcher**. Screenshots are allowed.
- **Quick share** on the card view sends the whole card through the system share sheet — AirDrop on iPhone, Quick Share on Android (Bluetooth and Wi-Fi, no internet), or any other app — as one file: a PDF card as its PDF, a card with a back as a two-page PDF made on the phone, a front-only card as its photo. For cards in the ID category, a one-line confirmation first: "This shares an unencrypted copy of the card." Sending a card over QR codes was removed, along with the camera permission (`android.permission.CAMERA` is blocked).
- **Recreate .md.** In a document's Details, **Recreate .md** reads the text on its pictures again and rebuilds its Details; in Documents, the same on every selected document, counting through them.
- **Details (.md)** on the card view (portrait, not while shown to staff) swaps the photos for the card as a Markdown document: its details (expiry and reminders, tags, source, added and updated dates, and the card id as its reference), then the text read off each side in code blocks. The text is selectable, and **Save .md file** shares it through the share sheet as `<card name>.md`, with the same ID confirmation as Quick share; the copy is deleted when the sheet closes.
- **Home screen widget (Android).** The widget shows pinned documents as a grid, with two columns at the default size and up to nine items when resized. Each cell shows a thumbnail or a document icon, the name, and an expiry warning when applicable. Tapping a cell opens Doc Keeper through its existing link and app lock still controls entry. The home screen shows these previews while app lock is on. If a system keyguard host uses the widget, app lock hides the grid there. The widget snapshot, including thumbnail data, is sealed with an Android Keystore key.
- **App updates (Android).** Copies installed from GitHub Releases can update themselves: **Settings → App updates → Check for updates** fetches the latest release's `version.json` and, if its version is newer, shows the version and release notes. **Download update** fetches the APK into the cache with progress (it can be stopped), checks it against the SHA-256 in `version.json` (releases without one are never offered), and **Install update** hands it to Android's installer through `modules/app-update`. The first time, Android asks the user to allow installs from Doc Keeper (`REQUEST_INSTALL_PACKAGES`). Nothing is checked or downloaded unless the user taps; the APK must come from this repository's releases and be signed with the same key, so cards survive the update. Not offered on iOS.
- **Problems (crash reports).** No analytics SDKs. Firebase Crashlytics is the chosen crash reporter (#120) but is not in the app yet. When it is added it stays off until the user opts in (at first launch or in Settings), its reports carry no document content or personal data, and the store privacy declarations are updated to match; until then the store privacy label is **Data Not Collected**. The app keeps its own log and a record of its last unexpected close on the phone (`src/diagnostics/`, `modules/crash-log`, ADR 0007): fatal JavaScript errors, native exceptions, Android's exit reasons (crash, native crash, not responding) and, on iOS, a launch that follows a run which never went to the background. A render error shows a **Something went wrong** screen with **Try again** instead of a blank crash. On the next launch, once unlocked, one prompt offers to send a report; **Not now** leaves it in **Settings → Problems**, which shows what happened and offers **Email report to the developer** (when the build has an address), **Share report** (a text file through the share sheet) and **Dismiss**. The report holds the error, phone model and OS, app version and recent log lines; never a card. Nothing is sent without one of those taps. The stores' own opt-in crash reports still cover what the app can't see.

## Backup

The **passphrase-encrypted export file** (`.cardholder`) is the manual backup format. Android also offers automatic folder and Google Drive backup.

- Export: user picks a passphrase (minimum 3 characters, numbers allowed, typed twice). The app states plainly that **a forgotten passphrase cannot be recovered**. File is shared via the system share sheet (Files, AirDrop, Drive, email…).
- Import: pick the file, enter the passphrase, then choose:
  - **Merge** — cards already on the device (same internal ID) are skipped, the rest are added.
  - **Replace** — wipes the device's cards first, behind a confirmation.
- Imported documents have no count limit.
- Settings shows "Last backup: <relative time>" and a gentle reminder when it is more than 30 days old and documents or notes changed since. With no saved backup, any documents or notes count as unprotected. The reminder stays in Settings.
- Android offers automatic backup: off (default), daily or weekly, to a SAF folder picked once with persistent permission. Setup saves the first backup before reporting success. It uses the same passphrase-encrypted format; the user may reuse their manual export passphrase or choose another, stored with device-only SecureStore protection until turned off. The latest seven automatic files in that setup's folder are kept, including across off/on; only recorded automatic files are pruned, after a successful new write. Changing folders leaves the old folder's files alone. Manual exports are never pruned.
- Android's WorkManager schedule is best effort (Expo also requires network availability, though backup itself makes no network request). Launch and foreground return catch up due backups. Failed writes do not advance the saved-backup date; Settings reports the failure. A new native build is needed for the background-task packages.
- Android with Google Play services also offers **Google Drive backup** (ADR-0010): daily or weekly, Wi-Fi only unless the user allows mobile data, to a visible "Doc Keeper Backups" folder in the user's own Drive. One-tap account choice through Play services' Authorization API, `drive.file` scope only (the app sees files it created or the user picks for it). Same passphrase-encrypted file, but the passphrase must be at least 12 characters; it is kept in device-only SecureStore while Drive backup is on. Keeps the latest 3 of its own uploads. The user can choose **Readable folders** instead of the encrypted file (ADR-0012): unencrypted copies by Space, put back from the app if changed in Drive, plus **Add from Drive** and the share target for bringing files in. A failed run retries quietly; after 7 days without a successful Drive backup (including waiting for Wi-Fi) one notification opens the Drive backup screen. Lost access shows **Reconnect Google Drive**; a full Drive says so. Turning off asks whether to keep or delete the Drive copies. **Import → Restore from Google Drive** lists the folder's backups on a new phone. It shares the folder backup's background task (`src/backup/androidAutoBackup.ts`, `src/backup/drive/`, `modules/google-drive-auth`).
- iOS offers the reminder and manual export only: the OS chooses background runtime, so a daily/weekly backup cannot be promised. No iOS background processing capability is enabled.

## Monetization

- The app is free with no document limit. Existing owners of the old unlimited unlock lose nothing.
- Settings alone offers **Buy me a coffee**, a voluntary tip with three consumable one-time products through `expo-iap`. Store-localized prices appear on each button. A tip unlocks no features; cancellation leaves the app undisturbed. Setup and test steps: `docs/payments.md`.

## Platform & UX baseline

- Expo, built as an **EAS dev build** (not Expo Go) because it uses native modules.
- **Phones only** (no tablet layout). **iOS 16+**, **Android 10+ (API 29)**.
- **English only**, with all user-facing strings in one file (`src/strings.ts`).
- Follows system light/dark theme. Text scales with the system font size. Screen-reader labels on every control and card.
- No onboarding carousel: the empty state *is* the onboarding — "Add your first document" plus "Your library is encrypted on this phone. Google Drive backup is optional."

## Visual design

Revised 2026-11-20: the native app uses the **Blue Accent · Showcase** design in `prototypes/blue-accent/`. The Home dashboard leads with blue favorites, followed by recently visited documents, notes and spaces. Home, Documents, Notes and Spaces are the four main destinations. Tokens live in `src/ui/theme.ts`; shared material is implemented in `src/ui/Surface.tsx`.

| Token | Light | Dark | Role |
|---|---|---|---|
| Page | `#F1F3F9` | `#101827` | background beneath soft blue and lilac washes |
| Surface | `#FFFFFF` | `#19253A` | opaque fallback and document content |
| Raised | `#E6EDF8` | `#26344B` | sheets, chips, tag pills, tooltips |
| Text / muted | `#1C2433` / `#596273` | `#F3F6FC` / `#B5C1D3` | primary and secondary text (4.5:1 on opaque surfaces) |
| Accent | `#3442E6`, white label | `#A7B3FF`, navy label | filled primary buttons, chosen chips, selection |
| Ornament | `#8AA7D1` | `#8AA7D1` | subtle icon tint |
| Outline | `#6E788B` | `#A5B3C8` | secondary button outlines |
| Negative red | `#B3263B` | `#FF8B9B` | destructive actions |
| Counter black | `#000000` | `#000000` | counter view only |

Raised panels and the floating dock use a translucent tint, a light edge and a diffuse shadow. iOS uses native backdrop blur; Android uses the tinted glass fallback. The card photos remain clear, and the counter view is never dimmed. The appearance toggle still cycles System → Light → Dark. Contrast tests check text on the opaque fallback colours in both palettes.

- **Type:** Public Sans remains bundled for consistent offline rendering. The scale is 12 / 14 / **16 body** / 18 / 31 (screen titles, as the prototype), with 32 for display. Headings use tight tracking; controls use sentence case.
- **Shape:** primary and secondary buttons use 17 pt corners with a 1 px inset top highlight; chips and small tiles 14 pt, panels 20 pt and the floating dock 28 pt. Document panels have a white 1 px edge and a very soft shadow (`SHADOW.soft`); editors end in a blurred, translucent page-coloured action footer. Chips are rounded. Card photos retain their physical card proportions.
- **Icons:** one rounded 1.7 pt vector outline set (`src/ui/RetroIcon.tsx`) based on the fluid glass prototype. Navigation, actions, fields, the empty state and expiry alerts share this vocabulary.
- **Launcher icon:** white `#FFFFFF` background, `#121212` outline, `#F7F6F3` document paper, `#5C5C5C` lines, `#8AA7D1` seal, and `#808080` shadow. Android's themed icon uses the mark's alpha mask.
- **Motion:** small fades smooth fields appearing on the edit screen, and the expiry alert sign pops in once. Motion is instant when Reduce Motion is on.
- **Entrance:** every screen's content fades and rises in over 0.4 s with the prototype's `cubic-bezier(.2,.8,.2,1)` (once, via `Screen`); it is instant when Reduce Motion is on. The card flip stays a spring: it is interruptible, so it tracks the finger instead of the prototype's fixed 340 ms turn. Intentional differences from the prototype: Public Sans instead of the system font.
- **Sheets:** Add opens a choice sheet. Document details, note details and editors open full-screen. The document editor asks before discarding changes. An ordinary delete does not ask: the document goes to Recently deleted with an Undo bar. Erasing for good (Recently deleted's **Delete now** and **Empty**) asks in a bottom sheet (`ConfirmSheet`, built on `BottomSheet`) with Cancel first and the destructive action last; the backdrop, Close and hardware back all cancel. Show to staff, image zoom, system pickers and the tip screen stay full screen.
- **Surfaces:** the page carries a quiet blue and lilac wash. Document library panels use the opaque surface colour without blur or shadow so the page gradient does not show through them; search, the tab bar and the Undo bar float above it. Card photos and text stay legible on stronger tints.
- Content left-aligned; only the empty state centres its single call to action.
- Avoid: glass over document details where it reduces readability, decorative motion, uppercase button labels.

## Stack

- `expo-router` (navigation)
- `expo-sqlite` (card rows + settings)
- `react-native-quick-crypto` (AES-256-GCM, PBKDF2, random bytes), `buffer` (byte/string conversion)
- `expo-secure-store` (device-only key)
- `expo-file-system` (encrypted image blobs, temp files)
- `react-native-image-crop-picker` (library picker, freeform crop — also crops shared-in images), `expo-image-manipulator` (list thumbnails)
- `expo-document-picker` (pick a PDF from Files)
- `expo-share-intent` (receive images and PDFs shared to the app: Android `SEND` for images and PDFs, `SEND_MULTIPLE` for images; its iOS share extension is turned off in `app.json` for now)
- `expo-brightness`, `expo-keep-awake`, `expo-screen-orientation` (counter view)
- `react-native-gesture-handler`, `react-native-reanimated` (pinch zoom), `react-native-draggable-flatlist` (pinned reorder)
- `expo-notifications` (expiry reminders)
- `@react-native-community/datetimepicker` (expiry date)
- `react-native-share` (share card front + back; share export file), `expo-document-picker` (import)
- `expo-iap` (optional consumable tips)
- `expo-font` (bundled Public Sans), `react-native-svg` (rosette)

## Quality & release

- **Jest** unit tests for encryption round trips, export/import (wrong passphrase, merge, replace), document creation beyond ten and tip transactions, reminder scheduling.
- One **Maestro** E2E flow: add a card → it appears in the document list unpinned → open it full-screen → flip it.
- Manual checks on real devices: library pick, share-in from Photos (1 and 2 images, and beyond ten documents), crop, brightness, purchases (store sandboxes).
- Release: TestFlight + Play internal testing with friends and family, then public. Needs a one-page privacy policy (both stores require one) and the "Doc Keeper" store name checked for availability.

## Implementation notes (decided while planning)

These follow from the agreed design; they're recorded so nobody re-derives them.

- **Everything about a card is encrypted, not just "sensitive" fields.** SQLite holds only `id`, `pinned`, `position`, timestamps and an encrypted JSON payload. Search and tag filtering happen in memory after decryption — datasets are tiny.
- **Backup exclusion.** Android: `android.allowBackup: false`. iOS: files in the app container can still be swept into an iCloud device backup, but they are useless there because the key is `…ThisDeviceOnly` and never leaves the original phone. On launch, if card data exists but the key is missing or doesn't match (a "key-check" value fails to decrypt), the app shows a recovery screen: "Cards from a previous device can't be opened — import your Doc Keeper backup file" with **Import backup** and **Start fresh**. It never crashes or shows garbage.
- **Plaintext never sits on disk in the app's storage** except transiently: picker/crop temp files, picked PDFs, their rendered pages and the decrypted copy a stored PDF is drawn from (`pdf/` cache, deleted as soon as its pages are drawn), and images received through share-in are deleted right after encryption (or when the add is cancelled), and decrypted share files go to a `share/` cache folder that is emptied at every launch and before every share.
- **Thumbnails.** A ~400px encrypted thumbnail of the front is stored per card so the list never decodes full-size images.
- **Reminder cap.** iOS allows 64 pending local notifications per app. Reminders are re-planned from scratch after every change and at launch, scheduling only the soonest 60.
- **Tips.** The app contacts the store only while the user is on Settings → Buy me a coffee. Tips unlock nothing and are consumed after purchase.
- **Imports are all-or-nothing.** The whole file is validated before anything changes; a bad file leaves the device untouched.
