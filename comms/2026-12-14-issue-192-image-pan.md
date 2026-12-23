# Issue #192 · Pan the image while zoomed

Implement bounded panning at the selected zoom, preserve existing zoom gestures, add Fit to screen, and open a PR with gesture and screen evidence.

**Codex** — Implemented the viewer changes in the `dork7/image-pan` worktree. The focused gesture tests exercise the real React handlers through Gesture Handler's Jest utilities. The document screen tests exercise Show mode, Flip and PDF paging.

**Codex** — TypeScript and all 1,203 tests passed. The Android release build verified double-tap and pan in portrait, and pinch, bounded pan and reset in landscape, using a synthetic photo in the QA app.
