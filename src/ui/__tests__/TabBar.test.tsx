import { fireEvent, render, screen } from '@testing-library/react-native';
import { Fab } from '../Fab';
import { TabBar } from '../TabBar';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));

beforeEach(() => {
  mockReplace.mockClear();
});

test('four tabs, with the current one announced as selected', async () => {
  await render(<TabBar active="settings" />);
  for (const key of ['home', 'documents', 'spaces', 'settings']) {
    expect(screen.getByTestId(`tab-${key}`).props.accessibilityRole).toBe('tab');
  }
  expect(screen.getByTestId('tab-settings').props.accessibilityState).toEqual({ selected: true });
  expect(screen.getByTestId('tab-documents').props.accessibilityState).toEqual({ selected: false });
  expect(screen.queryByTestId('tab-notes')).toBeNull();
});

test('tapping another tab replaces the screen; tapping the current one does nothing', async () => {
  await render(<TabBar active="documents" />);
  await fireEvent.press(screen.getByTestId('tab-documents'));
  expect(mockReplace).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('tab-spaces'));
  expect(mockReplace).toHaveBeenCalledWith('/spaces');
});

test('the floating navigation contains only destinations', async () => {
  await render(<TabBar active="spaces" />);
  expect(screen.queryByTestId('tab-bar-appearance-toggle')).toBeNull();
  expect(screen.getByTestId('tab-spaces').props.accessibilityState.selected).toBe(true);
});

test('the + button is labelled and presses through', async () => {
  const onPress = jest.fn();
  await render(<Fab label="Add image" onPress={onPress} testID="fab" />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add image' }));
  expect(onPress).toHaveBeenCalled();
});

test('the screen\'s add action sits in the bar beside the tabs, and only when given', async () => {
  const onPress = jest.fn();
  await render(<TabBar active="home" action={{ label: 'Add document', onPress, testID: 'add' }} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add document' }));
  expect(onPress).toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();

  await render(<TabBar active="spaces" />);
  expect(screen.queryByRole('button', { name: 'Add document' })).toBeNull();
});

test('at 200% text, tabs keep accessible names without clipped captions', async () => {
  const dimensions = jest.spyOn(require('react-native'), 'useWindowDimensions', 'get')
    .mockReturnValue(() => ({ width: 360, height: 800, scale: 3, fontScale: 2 }));
  try {
    await render(<TabBar active="home" />);
    for (const label of ['Home', 'Documents', 'Spaces', 'Settings']) {
      expect(screen.getByRole('tab', { name: label })).toBeTruthy();
      expect(screen.queryByText(label)).toBeNull();
    }
  } finally {
    dimensions.mockRestore();
  }
});
