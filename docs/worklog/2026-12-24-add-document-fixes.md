# Adding a document: Space chips, Recently visited and tags (#208)

## Changed

- **Space chips** no longer draw the outlined color square, which looked like an empty checkbox. #105 added it and the checkbox clean-up of 2026-12-23 missed it. The chosen Space is still filled with its color. Every Space choice uses the same `SpaceField`: new and edited documents, Multiple files, profiles, notes, Move to Space. The color choice in New space keeps its squares, because there they show the colors.
- **A new document leads Recently visited** as soon as it is saved, and says "Added just now" until it is opened. Before, only the details screen recorded a visit. `create` in `src/cards/cardStore.ts` records it, so single documents, Multiple files and profiles are covered; restoring a backup is not. Adding a document that replaces a saved one also counts.
- **Tags:** the chips stay in view while a new tag is typed, and the form scrolls so its Cancel and Add buttons sit above the keyboard. A typed tag that wasn't added yet is saved with the document (and by the tag sheet's button). If it is too long, or one too many, the save stops and says why. The tag sheet no longer cuts names at 24 characters. Multiple files shows a tag problem on the field.

## Tag cases on the emulator

Android 15 with Google Play, debug build, synthetic documents. Before: the app code of `fe215d9` on the packages from before #204, because `fe215d9` itself crashed at launch (fixed in #209). After: this branch with `22070ef` merged, on its own packages.

| Case | Before | After |
|---|---|---|
| Photo reading suggests a tag | pass | pass |
| Pick, unpick several existing tags | pass | pass |
| Chips and Add button in view while typing a new tag | **fail** | pass |
| New tag, then Add | pass | pass |
| New tag typed, then Add document | **fail**, dropped | pass |
| Tags kept after saving and reopening | pass | pass |
| Edit: tags are on, one taken off | pass | pass |
| Ninth tag refused | pass | pass |
| Name over 24 characters, editor | pass | pass |
| Name over 24 characters, tag sheet | **fail**, cut to 24 | pass |
| Tag typed in the tag sheet, then Save tags | **fail**, dropped | pass |
| Tag too long in Multiple files | **fail**, blames the file | pass |
| Filter Documents by tag | pass | pass |
| Search the library by tag | pass | pass |
| Photo reading leaves the user's tag alone (#92) | pass | pass |
| Remove a tag on the document, then Undo | not run | pass |
| Tag a selection of documents | not run | pass |
| Chips keep their order during save (#163) | Jest only | Jest only |

Screenshots (before, after) are in `assets/2026-12-24-add-document-fixes/`.

## Checks

`npm run typecheck` and the full Jest suite pass (1,288 tests in 134 suites).
