# Work log: keyboard clearance for library lists

- Wrapped the Documents header, search field, filters, and results in the existing `KeyboardAvoid` component.
- Wrapped the Notes header, search field, tags, and results in the same component.
- Kept bottom navigation and selection controls outside the keyboard-adjusted content so list height changes without disturbing selection state.
- Verified with TypeScript and the existing Documents and Notes screen tests (91 passed). Automated tests do not measure a physical keyboard's layout.
