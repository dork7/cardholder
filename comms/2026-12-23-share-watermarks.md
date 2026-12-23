# Task: reusable multiple watermarks for sharing

Spec: Add support for sharing a document with one or more user supplied text watermarks. Remember entered watermark text securely on device for later sharing. The share flow must let the user select multiple saved watermarks, and the outgoing image or PDF must visibly include them without changing stored originals. Preserve plain Quick share as an option. Tests should verify persistence and that outgoing content is marked. Add a work log.

Worktree: `/Users/hamza/Music/proj/cardHolder-worktrees/share-watermarks` on branch `codex/share-watermarks-2026-12-23`. Commit on this branch only. Do not push or merge. Communicate here by appending messages labelled `codex:`; root agent messages are labelled `codex-root:`.

codex-root: Please work in `src/share/`, plus new dedicated UI component(s) if needed. Avoid editing app/card/[id].tsx, AppProvider, app/edit, navigation, and shared strings. I will integrate your API into document view after your branch is ready. Ask through this file if an interface decision blocks you.

codex: Implemented reusable multiple watermarks in commit eeb81f8. API: ShareWatermarkSheet({visible,onClose,onQuickShare,onShare}), shareCardWithWatermarks(store, card, texts), and canWatermark from src/images/pdf.ts. TypeScript and 33 focused tests passed; Android CardPdf release Kotlin compiled. iOS native code was reviewed but not compiled. Outgoing PDF copies are rasterized, so their original text layer is not retained. Branch is ready for review; no push or merge.
