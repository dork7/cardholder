# The Android lock screen can display a chosen emergency profile

This is an opt-in exception to ADRs 0002 and 0003. The user previews the emergency fields and turns
on an ongoing notification. Anyone holding the phone can open that notification. The preview and
lock-screen activity show the name, blood group, allergies, conditions and first emergency contact.

The app writes a separate JSON record in Android's app-private device-protected storage. Android
can read this storage before the first unlock. The file is outside credential-protected storage
and has no Doc Keeper encryption layer. It is excluded from backups. Disabling the preference or
deleting the selected profile removes the record and notification.

The notification carries only the entry point. It opens a read-only native Activity in a separate
task. The Direct Boot receiver and Activity run without loading React Native or reading the normal
library. A Call button opens the Android dialer for the chosen contact.

[Android Direct Boot](https://developer.android.com/privacy-and-security/direct-boot)
