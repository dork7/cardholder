# Document editor, viewer, and selection updates

- Removed visible checkbox glyphs from document selection and sort/filter options. Selected rows now use the theme's selection surface; accessibility still reports the selection state.
- Removed Blur Preview controls from the document editor. Existing saved values remain supported by storage.
- Added an on-demand expiry scan in the editor using the document's current front and back images.
- Tapping a document photo or PDF page opens the existing full-screen viewer, on the corresponding side or page.
- Selected Space color chips display the chosen color.
- Changed the batch screen title to “Multiple files”.
- Search results use theme text in dark mode. Search, People, and Drive Backup inputs clear the keyboard through the shared keyboard wrapper.

Checks: focused editor, viewer, and gesture tests; TypeScript typecheck.
