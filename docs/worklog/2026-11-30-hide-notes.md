# Hide the Notes feature — 2026-11-30

**Ask:** hide the notes feature for now.

**Approach:** one switch, `NOTES_ENABLED = false` in `src/config.ts`. Every way in is gated on it;
note data, storage, backups, and the note screens are untouched, so setting it back to `true` restores everything.

Hidden while off:
- Notes tab in the tab bar (`src/ui/TabBar.tsx`)
- "Note" in the + add sheet, and the + button label becomes "Add document" (`src/showcase/ShowcaseActions.tsx`, `app/index.tsx`, `app/documents.tsx`)
- "New note" launcher quick action and its `/note/new` route (`src/shortcuts/quickActions.ts`)
- Notes panel on Home and in Spaces; note counts in the space carousel (`app/index.tsx`, `app/spaces.tsx`)
- Pinned notes on Documents (`app/documents.tsx`)
- Linked notes section on a document's details (`app/card/[id].tsx`)
- Shared plain text no longer opens a new note (`src/share/ShareInReceiver.tsx`)

Still reachable: a reminder already scheduled for a note opens it, and so does a direct link to `/notes`.

**Tests:** notes tests pin `NOTES_ENABLED: true` with `jest.mock` so they keep covering the feature;
`src/ui/__tests__/notesHidden.test.tsx` checks the hidden state. 962/962 passing, `tsc` clean.
