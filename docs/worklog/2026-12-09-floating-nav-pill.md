# Floating dark pill nav bar with a separate round add button (#188)

## What changed
- `src/ui/TabBar.tsx`: the bottom bar is now a floating, fully rounded dark pill (dark in both themes).
  The selected tab gets a lighter chip, white icon and bold label; other tabs are muted grey.
  The chip slides between tabs (260 ms, skipped under reduce motion). Each tab screen mounts its own
  bar, so a module-level `lastTab` remembers where the chip was and animates from there.
- The bar takes an optional `action` (the screen's add action). It renders as a round coral "+"
  beside the pill, as tall as the pill, with a soft coral underline (`src/ui/Fab.tsx`). The button
  is no longer absolutely positioned above the bar.
- `src/ui/theme.ts`: new `dock` tokens (bar, chip, idle, selected, edge, action, onAction) for light and dark.
- `src/ui/AppearanceToggle.tsx`: inside the pill it has no tile of its own and uses the muted dock colour.
- Home, Documents, Notes and Spaces pass their add action to `TabBar`; `ShowcaseAdd` is removed
  (Spaces uses `useShowcaseAdd` directly). The extra bottom padding that kept lists clear of the old
  floating + button is gone, since the bar stays in layout flow and covers nothing.

## Checks
- `npm run typecheck` clean; `npx jest` 125 suites / 1181 tests pass (new test: the add action sits in the bar, only when given).
- Signed release build (1.34.0) on the Pixel 9 Pro emulator: launches with no crash; Home, Documents,
  Spaces reachable; light and dark checked. The emulator's old debug-signed install had to be
  uninstalled first (different signing key), so its sample document was lost.

## Screenshots
- Before: `assets/2026-12-09-floating-nav-pill/before-home.png`
- After: `after-home-light.png`, `after-documents-light.png`, `after-home-dark.png`, `after-spaces-dark.png`
