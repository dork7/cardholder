# Triage: five ready tickets to Codex

Session started 2026-11-30. Codex fixes the needs-triage tickets that were clear enough to hand off:

- #123 Ask for notification permission (Android 13+) wherever a reminder is set
- #102 Android back: go back instead of exiting, double back to exit
- #108 Full-screen document: rotate, brightness toggle, back closes, full-width buttons
- #98 Polish from the 2026-11-22 e2e run: copy and layout nits
- #47 The + button often ignores the first tap after switching tabs

Not handed off: #89 (already fixed in 61c4d4e: `importantForAccessibility="no-hide-descendants"` in
`src/security/AppLockGate.tsx`, with a test) — to be closed. #88 fixed in 6bd5fa3 — to be closed.

Where: worktree `../cardHolder-triage`, branch `codex/triage-ready` from main 2085230.
`node_modules` is a symlink to the main checkout. Codex cannot write git metadata or reach the network;
Claude reviews, commits (one commit per ticket), merges and closes the issues.

Context: main also has uncommitted work hiding Notes (`NOTES_ENABLED = false`) and People
(`PEOPLE_ENABLED = false`) in `src/config.ts`. It is not in the worktree; Claude merges around it.

Files: issue text `issues.md`, brief `prompt.md`, chat `chat.md` (Codex ↔ Claude),
run log `codex-run.log`, Codex's last message `codex-last.md`.

## History

- 2026-11-30: worktree created, Codex launched on all five tickets in one run.
- 2026-11-30: Codex finished all five. Claude review: root back handler now registers once (reads the
  path from a ref) so screen handlers always run first; removed Codex's extra tap-to-close button in Show
  (#108) because hold-to-finish is the handover guard, and kept the staffHint wording. Full jest 972/972,
  tsc clean. Committed on `codex/triage-ready`: 8421a8e #47, 4d41888 #98, daaa3f3 #102, f9798d5 #108,
  a252db6 #123. Not merged yet: main has uncommitted Notes/People hiding work.
