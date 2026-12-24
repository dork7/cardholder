# Photo library names in Multiple files (#222)

On Android, `react-native-image-crop-picker` copies each picked photo into its cache as `<System.currentTimeMillis()>.<ext>` and reports that copy's name. Multiple files used it as Document name, so photos were saved as titles like `1798144701828`.

## What changed

- `isPickerCopyName` treats a library file name as the picker's copy only when it is 13 digits plus an extension and the number is a moment within the last day (up to a minute ahead). Other numbers, such as `1500000000000.jpg` or a seconds timestamp, and every Choose from Files name, are kept.
- A picker copy starts with a blank, editable Document name. Each unnamed photo is then read in the background, one at a time, with the same rules the single-photo editor uses (`analyzeImage` → `name`). The suggestion fills the field with the "Suggested from the photo" hint.
- A suggestion never replaces the user's typing. Once the user edits the field, even to blank, nothing read off the photo fills it.
- Saving before the suggestion arrives uses the name read at save time, unless the user edited the field. A payment card gets no name suggestion, as in the editor.
- Merging two photos keeps a name either photo has. Otherwise it uses the name read off the two photos before the merge, unless the user cleared one.

## Previous attempt

The first fix (a18f416) only blanked 10- or 13-digit names. The document then saved as the generic "Document", and the verifier rejected it.

## Android 15 emulator (cardholder_play35, debug build)

From a clean install, Multiple files → Choose from photo library:

- [One photo](assets/222/single.png): `test-library.jpg` comes back from the picker as a timestamp copy. Document name shows "City Library" with "Suggested from the photo".
- [Two photos](assets/222/pair.png): adding `test-loyalty.jpg` gives it "Pineapple Coffee Club". The first photo keeps "City Library".
- [Merge into one](assets/222/merged.png) keeps "City Library".
- [Saved](assets/222/saved.png) without typing: Documents lists "City Library".
