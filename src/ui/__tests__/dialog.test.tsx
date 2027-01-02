import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { dialog, DialogHost, notify, NoticeHost, NOTICE_MS, resetDialogs } from '../dialog';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
afterEach(() => act(() => resetDialogs()));

test('a confirmation shows in the app sheet, Cancel first, and runs the chosen action once', async () => {
  const remove = jest.fn();
  const cancel = jest.fn();
  await render(<DialogHost />);
  expect(screen.queryByTestId('dialog')).toBeNull();
  await act(async () => dialog.alert('Delete note?', 'It cannot be restored.', [
    { text: 'Delete', style: 'destructive', onPress: remove },
    { text: 'Cancel', style: 'cancel', onPress: cancel },
  ]));
  expect(screen.getByRole('header', { name: 'Delete note?' })).toBeTruthy();
  expect(screen.getByText('It cannot be restored.')).toBeTruthy();
  expect(screen.getByTestId('dialog-button-0')).toHaveTextContent('Cancel');
  expect(screen.getByTestId('dialog-button-1')).toHaveTextContent('Delete');
  await fireEvent.press(screen.getByTestId('dialog-button-1'));
  expect(remove).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
  expect(screen.queryByTestId('dialog')).toBeNull();
});

test('closing the sheet any other way counts as Cancel', async () => {
  const cancel = jest.fn();
  await render(<DialogHost />);
  await act(async () => dialog.alert('Discard?', undefined, [{ text: 'Keep editing', style: 'cancel', onPress: cancel }, { text: 'Discard' }]));
  await fireEvent.press(screen.getByTestId('dialog-close'));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('dialog')).toBeNull();
});

test('a notice shows as a snackbar and goes away by itself', async () => {
  jest.useFakeTimers();
  try {
    await render(<NoticeHost />);
    await act(async () => notify('Backup saved'));
    expect(screen.getByTestId('notice')).toHaveTextContent('Backup saved');
    await act(async () => { jest.advanceTimersByTime(NOTICE_MS); });
    expect(screen.queryByTestId('notice')).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});
