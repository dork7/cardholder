# Issue #135 — payment cards

Implemented payment-card recognition and editing from on-device rule-based OCR. A Luhn-valid 13–19 digit number suggests the payment kind, network from prefix, last-day-of-month expiry, uppercase cardholder name, and known issuer bank when printed. Bank and currency are editable; common currencies are offered as chips. The default title uses bank, network, currency and last four digits when available.

Payment details live in the existing encrypted card payload. The full number is masked on the saved screen until Reveal card number is pressed, and reveal resets when the app leaves the foreground. Duplicate matching uses a SHA-256 key derived from the full number. Search and Details include only the last four digits. OCR transcripts for payment cards are discarded so printed CVV and full numbers do not enter the text index or Markdown export. Recreate .md and background OCR backfill skip payment cards.

Verification: `npm run typecheck`; `npm test -- --runInBand`. Device verification remains for the owner; no E2E or emulator testing was run under the task instruction.

## 2026-12-08 follow-up

Replacing a payment-card photo now clears OCR-derived payment values and the old duplicate key before the replacement is read. A newly recognized number supplies a new hash; values edited in the current form stay with the user's choices. Regression tests cover an unsaved replacement, a saved card, the duplicate key, and user-edited fields.
