# Photo library names in Multiple files (#222)

Android can return a timestamp as a photo’s filename. Multiple files now leaves Document name blank for library filenames that look like Unix timestamps in seconds or milliseconds. The review shows the photo’s position until a name is entered. Readable photo names and names from Choose from Files are unchanged.

The batch editor reads text at save time. This change uses the blank-name option and leaves that timing unchanged.

## Android 15 emulator

Picked the synthetic City Library photo [alone](assets/222/single.png) and [with Pineapple Coffee Club](assets/222/pair.png). Both names stayed blank. [Merge into one](assets/222/merged.png) also left the name blank. After saving, [Documents](assets/222/saved.png) showed the default title “Document”.
