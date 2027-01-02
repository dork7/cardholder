// For screen tests written against Alert.alert: routes the app's sheet dialogs and notices to
// Alert.alert, so a test can keep spying there and pressing the buttons it was given. The sheet
// itself is tested in src/ui/__tests__/dialog.test.tsx. Use with
//   jest.mock('<path>/src/ui/dialog', () => require('<path>/test/dialogAsAlert').dialogAsAlert());
export function dialogAsAlert() {
  const { Alert } = jest.requireActual('react-native');
  const actual = jest.requireActual('../src/ui/dialog');
  return {
    ...actual,
    dialog: { alert: (...args: Parameters<typeof Alert.alert>) => Alert.alert(...args) },
    notify: (message: string) => Alert.alert(message),
  };
}
