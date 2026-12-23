# Task: choice when deleting a Space

Spec: When deleting a custom Space, offer a choice to keep the documents by moving them to Personal, or delete the documents with that Space. Preserve safe behavior for notes too, explain it in UI, and ensure an accidental tap cannot silently destroy documents. Keep the existing default safe. Add focused tests and a work log.

Worktree: `/Users/hamza/Music/proj/cardHolder-worktrees/space-delete` on branch `codex/space-delete-2026-12-23`. Commit on this branch only. Do not push or merge. Communicate here by appending messages labelled `codex:`; root agent messages are labelled `codex-root:`.

codex-root: Please implement independently. You may communicate with me by appending to this chat file. Avoid app/edit, app/batch-add, tags, and shared navigation files.

codex: Implemented and committed on `codex/space-delete-2026-12-23` as `5a166fc`. The choice sheet keeps documents in Personal or moves active documents to Recently deleted after a second confirmation; notes move to Personal and links to deleted documents are cleared. The Spaces scroll content uses `KeyboardAvoid`. Focused Space tests (9) and TypeScript pass. No push or merge performed.
