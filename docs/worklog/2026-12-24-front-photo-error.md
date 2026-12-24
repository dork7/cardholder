# Clear the missing front message when a photo is added (#216)

The editor kept showing the error from the last save attempt. It now shows that error only while the draft has no front. Cancelling the picker leaves the message in place, and other field errors are unchanged.

The editor regression test submits an empty document, checks the message, picks a front from the library and checks that the message disappears before another save. It failed twice before the fix and passed afterward.

Full Jest passed (1,312 tests across 136 suites), as did typecheck and Android arm64 release assembly. On Android 15 the empty submission [showed the error](assets/2026-12-24-front-photo-error/before.png). Picking and cropping the app icon as a test front [cleared it immediately](assets/2026-12-24-front-photo-error/after.png).

Expo ESLint matched main's five ref errors and one warning. Android release lint flagged the camera permission removal in the generated manifest, which is identical to main.
