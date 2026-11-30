# Hide the People feature — 2026-11-30

**Ask:** use tags for owners instead of People; keep Spaces as they are (custom Spaces stay in #105).

**Approach:** `PEOPLE_ENABLED = false` in `src/config.ts`, like `NOTES_ENABLED`. Data, backups and the
`/people` route are untouched; setting it to `true` restores everything.

Hidden while off:
- Settings → People section (`app/settings.tsx`)
- Person filter chips on Documents, and any remembered Person filter is ignored (`app/documents.tsx`)
- Person field on the document editor (`app/edit/[id].tsx`); a document's existing Person is kept on save
- "Belongs to <name>" on a document (`app/card/[id].tsx`)

Kept: the profile editor's Person picker (`app/profile/[id].tsx`). A profile's name comes from its
Person, so profiles still create and use one.

**Tests:** `src/cards/__tests__/homeScreen.test.tsx` pins `PEOPLE_ENABLED: true` to keep covering the
Person filter. 962/962 passing, `tsc` clean. Closed #106.
