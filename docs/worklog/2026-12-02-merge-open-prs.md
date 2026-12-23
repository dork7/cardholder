# Merge the open PR backlog (2026-12-02)

Merged all 24 open PRs into main with merge commits (stacked PRs #145→#158→#159 and #160→#161 kept their history). Opened #164 for `feat/drive-backup`.

Clean merges: #140 #141 #142 #144 #147 #148 #150 #152 #153 #155 #156 #157 #162 #163.

Merged after resolving conflicts with main:

- #164 Drive backup: Restore from Google Drive kept on the import screen alongside the restore-conflict flow from #147. Drive downloads go through the same `run()` guard.
- #143 Move document to a Space: kept the Move sheet and dropped the template sheet that #140 moved into Edit.
- #145, #146, #158, #159: Notes screen now combines multi-select, drafts, checklist progress and the direct Write note button.
- #151 Global search: import-only conflicts.
- #154 Custom Spaces (largest):
  - one write queue, `queueLibraryWrite`, replaces `queueNoteWrite`
  - custom Spaces travel through merge and replace restores with conflicts
  - card and note `setSpace` check the Space still exists (`currentSpaceId`) and compare by `storedSpaceId`
  - the selection-move undo and the batch-add default keep custom Space ids
  - new test: moving into a custom Space, then deleting it, falls back to Personal
- #160, #161 Emergency profiles: both sides kept in app.json, the layout and AppProvider. Restore still clears emergency choices before applying a backup.

Verification on main: `tsc` clean, 118 suites / 1043 tests pass, `expo export --platform android` bundles.

Also closed issues that were already done on main: #47 #98 #102 #108 #123 (codex/triage-ready), and #67–#73 per the #100 audit plus #74.
