# Keep tag errors on the right field (#213)

- Add document reveals the new tag box when a name is refused. Repeated taps leave the error above the keyboard when it is already visible.
- Multiple files checks every file with the same tag rules as the field. Save selects the first invalid file before processing any files. Correcting its tags lets the whole batch save.

## Android 15 emulator

- [After two taps on Add document](assets/213/repeated-save.png), the tag error and keyboard are both visible.
- [After tapping Save documents](assets/213/batch-save.png), the selected file stays in review with only the tag error.
