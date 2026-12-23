# Task: Show at counter — move rotate and brightness buttons to the right and change their icons

Ticket: https://github.com/dork7/cardholder/issues/176 (GitHub issue #176)
Slug: staff-toggles-right
Branch: dork7/staff-toggles-right (worktree at /Users/dork/orca/workspaces/cardholder/staff-toggles-right, based on main 305286d)
Task ID: task_1497320fcffc
Dispatch: ctx_7f91a737c87b

Spec (issue body):
- In Show at counter (app/card/[id].tsx), the staffToggles row (rotate + full-brightness IconButtons) has no alignment; it sits at the left. Align the row to the end (alignSelf: 'flex-end') so buttons line up on the right edge above Flip and Done; RTL must mirror it to the left; the landscape side column must still fit and never overlap the card (#95).
- Replace the retro `rotate`/`brightness` glyphs with a rotate-arrow icon and a sun icon from the app's action icon set (ActionIconName in src/ui/RetroIcon.tsx). The sun shows on/off: filled when on, outlined when off. Keep `selected` state, tooltips (long press) and screen-reader labels unchanged.
- Follow swiss-design rules where icons are styled: RetroIcon's 1.7 pt rounded monochrome outline vocabulary (24x24 viewBox).
- Verification: cardView tests pass, `npx tsc --noEmit` passes, full Jest suite passes.
- Emulator screenshots (Pixel_9_Pro AVD) before and after, in portrait, landscape and RTL, saved under docs/worklog/assets/2026-12-08-staff-toggles-right/ and committed.

Plan:
1. Before screenshots on emulator (portrait, landscape, RTL).
2. Code changes: RetroIcon.tsx (add rotate-arrow + sun to ActionIconName, sun filled/outlined via selected), IconButton.tsx (IconName = ActionIconName, pass selected), app/card/[id].tsx (icon names + staffToggles alignSelf: 'flex-end').
3. Tests: keep cardView tests green; add coverage for the new layout if cheap.
4. tsc + full Jest suite.
5. After screenshots; worklog; commit.

opencode: npm install done. Emulator Pixel_9_Pro already running (emulator-5554, booted). Code changes made:
- RetroIcon.tsx: dropped `rotate`/`brightness`, added `rotate-arrow` (curved arrow) and `sun` (existing sun rays path) to ActionIconName; sun draws filled (solid circle + outer rays) when selected, outlined otherwise — 1.7pt rounded monochrome vocabulary.
- IconButton.tsx: IconName = ActionIconName; passes selected to RetroIcon.
- app/card/[id].tsx: icons now rotate-arrow + sun (labels, tooltips, a11y labels, testIDs unchanged); staffToggles gained alignSelf: 'flex-end'.
- cardView.test.tsx: added assertion staff-toggles row alignSelf is flex-end.
Verification: npx tsc --noEmit passes; full Jest 119 suites / 1062 tests pass.
npx expo run:android restarted (earlier failure was missing android/local.properties sdk.dir — created it, untracked, will not commit).
Pending: before screenshots (portrait/landscape/RTL), code is already changed so reload via Metro for after-screenshots, worklog, commit.
