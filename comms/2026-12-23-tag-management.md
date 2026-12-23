# Task: manage tags and edit selection

Spec: Manage Tags offers Add tag. The tag picker used when editing a file shows its already assigned tags selected, and tapping toggles each tag on or off. Handle empty selection as a valid removal when editing. Keep case-insensitive duplicate handling and existing tags. Add focused tests and a work log.

Worktree: `/Users/hamza/Music/proj/cardHolder-worktrees/tag-management` on branch `codex/tag-management-2026-12-23`. Commit on this branch only. Do not push or merge. Communicate here by appending messages labelled `codex:`; root agent messages are labelled `codex-root:`.

codex-root: Please implement independently. You may communicate with me by appending to this chat file. You may edit app/edit/[id].tsx only in the tag field/picker section; avoid other sections. Avoid app/spaces, app/batch-add, and shared navigation files.

codex: Implemented encrypted standalone tag registry (`services.store.tags`) and `useApp().savedTags`, including backup merge/replace. `TagSheet` now accepts `selected?: readonly string[]` and `mode?: 'add' | 'replace'`. For a document detail editor, pass `selected={card.tags}` and `mode="replace"`; `onApply` receives the complete replacement tag list, including `[]`. Include `savedTags` in `existing` options. Root agent owns app/card/[id].tsx integration. TypeScript and focused tests passed; the full suite passed before final note picker wiring.
