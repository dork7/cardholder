# Search result thumbnails (#237)

Each row in Search library now starts with a small preview (48 × 30, hairline border, square-ish 3 pt corners) beside the existing title, type and snippet.

## What changed

- Documents show their stored thumbnail through `useCardImage(card, 'thumb')`, the same cached image the Documents list uses. For a PDF that thumbnail is the cover page, which is the first page unless the user picked another cover.
- The picture honours the document's `blurPreview` and is dimmed with `photoDim`, as on Documents.
- A note, or a document whose thumbnail is missing or still loading, shows an icon placeholder instead (note, profile, PDF or documents icon in `muted`).
- The preview is hidden from screen readers; the row's label and tap-to-open are unchanged.

## Tests

`src/search/__tests__/searchScreen.test.tsx` checks, in light and dark, that a document with a thumbnail shows the picture, that a PDF without one and a note show the placeholder, and that tapping the row still opens the document.
