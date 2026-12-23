# Readable Drive recovery after a parent is deleted

Continues [#182](https://github.com/dork7/cardholder/issues/182). On the existing `main`, deleting a Drive folder discarded some of the IDs the app needed to recover items previously moved out of that folder. The next backup could upload a second copy while leaving the original outside the mirror.

The mirror now keeps recorded descendant IDs when it rebuilds the backup root, a Space folder, or a document folder. The existing repair path moves surviving items back and recreates items that are missing or trashed.

Three fake Drive regression cases cover a moved image after document-folder deletion and a moved Notes folder after Space-folder or backup-root deletion. Each checks that the original item returns to the rebuilt tree and that app data stays the same.

## Recently deleted

The same repair now runs for previously mirrored documents while they remain in Recently deleted. It keeps each document's recorded folder and file names and puts back damaged or missing files. Erasing a document still sends its Drive copy to the trash.

A deleted custom Space is rebuilt in Drive while it holds one of those documents. The mirror saves the Space's name and color for metadata recovery after the Space is gone from the app. For older mirrors whose custom Space is already gone, intact metadata is preserved. If the metadata also needs rebuilding, the app uses the recorded folder name and the default Space color.

Fake Drive cases cover a moved and edited PDF in Recently deleted, missing metadata, rebuilding a deleted custom Space, and intact metadata on older mirrors. The Android picker test in #179 still determines the import route.
