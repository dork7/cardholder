# Photo library names in Multiple files (#222)

Android can return a timestamp as a photo’s filename. Multiple files now leaves Document name blank for library filenames that look like Unix timestamps in seconds or milliseconds. The review shows the photo’s position until a name is entered. Readable photo names and names from Choose from Files are unchanged.

The batch editor reads text at save time. This change uses the blank-name option and leaves that timing unchanged.
