# The Android lock screen can display chosen emergency profiles

This is an opt-in exception to ADRs 0002 and 0003. The user previews the emergency fields and
explicitly saves the profiles and fields they want to expose. Anyone holding the phone can open
the ongoing notification when Android displays it. The name identifies each profile. The suggested
fields are blood group, allergies, conditions and first emergency contact. Date of birth, address
and email require separate opt-in per profile.

The app writes a separate JSON record in Android's app-private device-protected storage. Android
can read this storage before the first unlock. The file is outside credential-protected storage
and has no Doc Keeper encryption layer. Backups exclude the file and the display preferences.
The app removes a profile from the snapshot when the user removes it from Settings or deletes its
document. Disabling the feature or confirming a backup restore clears the snapshot and notification.

The notification carries the entry point without profile content. It opens a read-only native Activity
in a separate task. The Direct Boot receiver and Activity run without loading React Native or reading
the normal library. A Call button opens the Android dialer for the chosen contact. Android controls
whether the notification appears on the lock screen and when the dialer requires authentication.

[Android Direct Boot](https://developer.android.com/privacy-and-security/direct-boot)
