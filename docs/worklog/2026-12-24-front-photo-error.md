# Clear the missing front message when a photo is added (#216)

The editor kept showing the error from the last save attempt. It now shows that error only while the draft has no front. Cancelling the picker leaves the message in place, and other field errors are unchanged.

The editor regression test submits an empty document, checks the message, picks a front from the library and checks that the message disappears before another save. It failed twice before the fix and passed afterward.
