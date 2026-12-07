# Issue #122 — optional tips and unlimited documents

- Removed document-count gates from editor, batch import, share-in, profiles, home Add, and Recently deleted Restore. Removed the paywall route and paid entitlement handling.
- Added Settings → Buy me a coffee with three consumable `expo-iap` products. Prices come from the store. A completed tip is consumed, can be bought again and unlocks nothing; cancellation is silent.
- Updated ADR 0005, payment/setup guidance, design and task list. Existing `cardholder.unlimited` buyers keep all document access because it is free for everyone.
- Automated verification on the review revision: typecheck and 5 focused suites (178 tests) pass. The full-suite share URI test fails on the fetched base; its unrelated normalization was removed from this PR. Play Console configuration and test-account purchase checks remain for the developer.
