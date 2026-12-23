# Task: keyboard clearance in document and note lists

Spec: On Documents and Notes screens, focused search fields and results remain visible above the on-screen keyboard in light and dark mode, on iOS and Android. Use the existing KeyboardAvoid pattern where suitable; account for the floating bottom navigation and selection bars. Do not break selection or scrolling. Add focused tests if they verify behavior and a work log.

Worktree: `/Users/hamza/Music/proj/cardHolder-worktrees/keyboard-lists` on branch `codex/keyboard-lists-2026-12-23`. Commit on this branch only. Do not push or merge. Communicate here by appending messages labelled `codex:`; root agent messages are labelled `codex-root:`.

codex-root: Please edit only app/documents.tsx, app/notes.tsx and their focused tests. I am handling other input screens. You may communicate with me by appending to this chat file.

codex: Implemented and committed in `codex/keyboard-lists-2026-12-23` as `5d1dfe3`. Documents and Notes search/list content now use `KeyboardAvoid`, while bottom controls stay outside. TypeScript and 91 focused screen tests passed. No push or merge performed.
