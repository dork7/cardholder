# Staff view: rotate and full brightness as small icon buttons

2026-12-08

- Rotate and full brightness in the staff view are small (48 pt) icon-only buttons, side by side
  in one row. Flip and Done keep their full-width labelled buttons.
- Full brightness shows its state: filled when on, outlined when off. Screen readers get the
  on/off label and `selected` state; a long press shows the label as a tooltip.
- `IconButton` gained `compact` (48 pt square) and `selected` (toggle state) props and accepts the
  `rotate` and `brightness` icons.
- Test: `cardView.test.tsx` checks the brightness button reports its toggle state.
