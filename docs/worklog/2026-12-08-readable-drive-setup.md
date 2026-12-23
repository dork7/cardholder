# Readable Drive backup: setup and first mirror (#180)

Ticket: https://github.com/dork7/cardholder/issues/180 (parent spec #177). Branch `dork7/readable-drive-setup`.

## What changed

- **Setup screen** (`app/drive-backup.tsx`): a "Kind of backup" choice between **Encrypted file**
  (default, unchanged: hint, passphrase and confirmation) and **Readable folders** (the plain warning
  that Google and anyone who can get into the Google account can open these documents; no passphrase
  fields). An enabled setup shows which kind it makes. New strings in `strings.driveBackup`; the intro
  no longer claims every backup is encrypted.
- **`src/backup/drive/readableMirror.ts`** (new): the readable mirror, kept beside the encrypted path.
  `driveBackup.ts` only branches on `config.mode` in `upload()` and `enable()`.
  ```
  Doc Keeper Backups/
    <Space>/                      every built-in and custom Space, even empty (pickup will need them)
      <Document>/                 displayName(card): name, else first tag, else "Document"
        front.jpg, back.jpg       photo documents
        <Document>.pdf            PDF documents (no cover picture, no thumbnails)
        front.jpg, photo.jpg      profile documents: the drawn front, plus the profile photo if any
        details.json
      Notes/<title>.md            only in Spaces that have notes
  ```
- **`details.json`**: `{ version: 1, card, images, files, person, space }`. `card` is exactly the
  backup format's card (via the new shared `backupEntry()` that `buildSnapshot` now uses too);
  `images` is the BackupCard images with the bytes removed (`front/back/profilePhoto: {aspect}`,
  `pdf: {pageCount, coverPage}`); `files` names the document's files by role; `person` and `space`
  carry the Person record and the Space (custom ones with colour) so restore can rebuild them.
  `entryFromDetails(details, bytes)` puts the bytes back into a BackupCard for `parseSnapshot`; the
  front picture stands in for the thumbnail. A test checks the round trip for photo, PDF, profile and
  custom-Space documents. For a PDF, restore (#183) must render the cover page again.
- **Notes**: YAML front matter (`id`, `title`, `tags`, `documentId`, `pinned`, `reminderAt` if set,
  `draft` if set, `createdAt`, `updatedAt`; values are JSON, which YAML reads as is; times are ISO 8601),
  then `# <title>` and the text. `title` is also in the front matter so an untitled note round-trips;
  an untitled note has no heading and its file is named with `strings.notes.untitled`.
- **Names**: `/ \ :` and control characters become `-`; trimmed; `.`/`..`/empty fall back; Space
  folders use `FOLDER_NAME_MAX_LENGTH` (30), documents and notes `NAME_MAX_LENGTH` (60). Clashes in a
  folder (ignoring case, NFKC) get ` (2)`, ` (3)`… in created order, then id (Spaces: built-ins in
  app order, then custom). `Notes` is reserved in a Space folder, so a document called Notes is
  `Notes (2)`. The suffix is kept within the limit by shortening the base.
- **Runs** in readable mode re-upload everything, but replace the recorded files (same Drive ids),
  rename/move recorded folders and files into place, upload anything recorded that Drive no longer
  has, and trash a recorded file whose role the document lost (e.g. a removed back). Documents in
  Recently deleted and deleted notes are left alone (#181). Wi-Fi only, problems, the overdue warning
  and `lastExportAt` are shared with encrypted mode unchanged. No passphrase is read or stored.
- **Failure handling**: the mirror state is saved after every new Drive id, so a run that fails
  partway is picked up without duplicates. A failed *enable* trashes the Space folders it made
  (best effort) before removing the setting.
- `test/fakeDrive.ts`: `failures.replace`, to fail replace-contents calls.

## Mirror state (for #181)

Saved as `mirror` on the Drive backup setting (only in readable mode; a readable setting with none
loads as empty; a malformed one is rejected like other invalid settings):

```ts
interface MirrorState {
  spaces:    Record<spaceId, { folderId; name; notesFolderId: string | null }>;
  documents: Record<cardId,  { folderId; name; spaceId; files: Partial<Record<'front'|'back'|'pdf'|'profilePhoto'|'details', MirrorFile>> }>;
  notes:     Record<noteId,  MirrorFile & { spaceId }>;
}
interface MirrorFile { id: string; name: string; fingerprint: string } // sha256 hex of the bytes uploaded
```

#181 can skip a file whose new bytes hash to the recorded fingerprint, and use the recorded
`name`/`spaceId` to detect renames and moves (already followed here, since re-running needed it).
`config.files` stays `[]` in readable mode; `folderId` is the shared top folder.

## Decisions to review

- **Profile photo**: the task listed only the drawn front + details.json for profiles. I also upload
  `photo.jpg` when the profile has a photo, otherwise restore from the tree would lose it.
- **Empty Spaces** get folders, so pickup (#185) has somewhere to drop files.

## Verification

- Service tests against the fake Drive (`src/backup/drive/__tests__/readableMirror.test.ts`): tree
  shape for photo, PDF and profile documents, notes, built-in and custom Spaces; file bytes; no
  base64 in details.json; details.json round-trips through `parseSnapshot`; note Markdown; clash
  suffixes and unsafe characters; later runs keep file ids; partway failure doesn't duplicate;
  Wi-Fi only + overdue warning; reconnect/full/failed problems and reset; cancelled chooser; encrypted
  still needs a passphrase. The existing encrypted tests pass unchanged.
- Screen tests (`driveScreens.test.tsx`): both modes offered, encrypted first with passphrase;
  readable shows the warning, hides the passphrase and enables `mode: 'readable'`; enabled setup shows
  its kind.
- `npx tsc --noEmit` clean; `npx jest`: 121 suites, 1104 tests pass.
- Not verified on a device: a real readable setup against Google Drive (names with suffixes, the
  real `move`/`replace` calls) and the screen's look.
