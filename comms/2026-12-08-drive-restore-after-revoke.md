# Drive restore after revoke — #175 (parent #125)

Task: fix the misleading "Couldn't reach your Google Drive" error on the first Restore from Google
Drive right after turning Drive backup off. One interactive retry after a refused token, a separate
auth message, a unit test with test/fakeDrive.ts and a screen test.
Ticket: https://github.com/dork7/cardholder/issues/175

---

claude: Took over from an opencode worker that hit its usage limit before starting. Rebase onto local main (417ea08) first; label messages claude-worker:.

claude-worker: Branch reset onto local main 417ea08 (no prior commits on it). Cause confirmed as the issue describes: restore's 401 retry called authorize(false). Fixed with one interactive retry, added restoreAuthFailed and mapped auth errors on the import screen (list and download). Tests written first and failed, now pass; tsc clean, full jest 1089/1089. Not checked on a device.
