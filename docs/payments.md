# Optional in-app tips

Doc Keeper is free, with no document limit or paid feature unlock. Settings → **Buy me a coffee**
offers three optional, one-time **consumable** tips. The screen says “Support the developer. No
features are unlocked.” It has no external payment link, account, analytics or receipt server.
Existing `cardholder.unlimited` purchasers keep access to every feature because everyone has it.
The old product should be deactivated in Play Console only after this release is available.

`src/purchases/store.ts` uses `expo-iap`. Opening the tip screen is the first store connection;
startup and the Settings list make none. The store supplies the localized `displayPrice` for each
button. A successful transaction is finished with `isConsumable: true`, so the same product can be
bought again. Pending payments are not consumed. Cancellation is silent. Duplicate events for one
transaction are coalesced, and an unfinished transaction is retried when the screen next opens.
No tip writes an entitlement, touches documents, or changes the UI outside the tip screen.

## Google Play setup (developer)

1. Complete the merchant payments profile, payout bank account and tax information.
2. Upload a signed internal testing build for the existing `com.hamza.cardholder` app before
   creating the products. Preserve the existing signing identity if GitHub APK users must update
   in place (ADR 0004). A GitHub APK or Expo Go cannot replace a Play-installed purchase test.
3. Create and activate one-time products `tip_small` (suggested AED 5), `tip_medium` (AED 15), and
   `tip_large` (AED 35), available as consumable purchases. Set countries and actual prices in
   Play Console; the app displays the store's price string, never a hard-coded amount.
4. Add test accounts under Settings → License testing, add the same accounts to the internal
   testing track, opt in, and install from the Play testing link.
5. After the new release is out, deactivate the old `cardholder.unlimited` product.

Use the existing Play distribution build setting when preparing an internal test build:

```sh
DOC_KEEPER_DISTRIBUTION=play npx expo prebuild --platform android --no-install
# Configure release signing with the upload key first.
cd android
DOC_KEEPER_DISTRIBUTION=play ./gradlew :app:bundleRelease
```

This change does not create products, change credentials, or run a release build. For iOS, configure
matching consumable products and the Paid Apps Agreement, tax and banking in App Store Connect,
then test through Sandbox or TestFlight.

## Verification before release

Automated: `npm run typecheck` and `npm test -- --runInBand` cover adding beyond ten documents,
localized product prices, consumption, repeated tips, cancellation, pending purchases, duplicate
events, and recovery of unfinished transactions.

On a Play-installed internal build with a license tester:

- Add more than ten documents using the editor, batch import, share-in, profiles and backup import.
  Confirm no purchase prompt appears, including on Recently deleted → Restore.
- Open Settings without store traffic, then open Buy me a coffee. Confirm all available tip buttons
  show the Play-localized prices and the no-unlock explanation.
- Buy the same tip twice. Confirm both purchases succeed, are consumed, and unlock nothing.
- Cancel a payment. Confirm no error or interruption; repeat the purchase successfully.
- Test pending, declined, offline and interrupted payments. A completed pending tip is consumed when
  the tip screen is reopened. Documents remain usable throughout.

References: [Play Billing integration](https://developer.android.com/google/play/billing/integrate),
[license testing](https://developer.android.com/google/play/billing/test),
[Expo IAP](https://github.com/hyodotdev/openiap/tree/main/libraries/expo-iap).
