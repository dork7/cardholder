# Merge two photos into one while adding (#212)

## Added

- **Merge into one** in Multiple files, offered when the review holds exactly two photos. The first photo goes on top, both at the same width, within the usual 1600-pixel photo size. Crops and turns made in the review are kept. The merged picture stays in the review, with the first photo's name and the tags of both, and is saved as one document. Merging is optional, and if it fails both photos stay and a message under the buttons says so.
- `stackImages` in `modules/card-pdf` (Android and iPhone) draws the merged picture. Builds without it hide the button.

## Changed

- **Use as front and back** moved from the bottom of the form to directly under the thumbnails, next to Merge into one, so both choices are in view as soon as two photos are picked.

The merged file is checked before the two photos are deleted: Android rejects a failed JPEG encode, and the app then opens the file to make sure it is a picture. If either fails, the file is deleted and both photos stay.

## Payment numbers

Merging two tall photos halves their size, which can make a small number unreadable. So both photos are read before they are merged, and a number found there is asked about at saving, as usual. If either photo can't be read, or reading takes too long, they are not merged and a message says why. Once it is saved, no other text from the picture is kept. A merged picture that carries a number does not offer Use as front and back, because that would lose the number.

## Emulator check

Android 15 with Google Play, debug build, synthetic photos.

| Case | Result |
|---|---|
| Two photos (1200×1600 and 900×1200) merged | one 600×1600 picture, first on top |
| Saved, then searched for a word from each photo | the one document is found both times |
| First photo turned, then merged | the turn is kept, 768×1600 |
| Photo with a test card number merged, then saved | asks about the number; Cancel keeps the picture in the review |
| Number saved, then searched for other text on that photo | nothing found |
| Not merged | saves two documents |
| Use as front and back | opens the crop step, as before |
| Three photos | merge is not offered |
| Temporary merged files after saving | none left |
| App killed with a merged picture unsaved, then opened again | the temporary file is deleted at launch |

A failed merge, an unreadable merged file, a photo that can't be read, a PDF in the review, and a number that can only be read before merging are covered by Jest only. The iPhone code has only been checked for syntax, not built or run.

Screenshots are in `assets/2026-12-24-merge-two-photos/`.
