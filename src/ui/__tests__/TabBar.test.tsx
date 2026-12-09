import { fireEvent, render, screen } from '@testing-library/react-native';
import { strings } from '../../strings';
import { Fab } from '../Fab';
import { TabBar } from '../TabBar';

// These cover notes as they work when the feature is shown (NOTES_ENABLED hides it for now).
jest.mock('../../config', () => ({ ...jest.requireActual('../../config'), NOTES_ENABLED: true }));

const mockReplace = jest.fn();
const mockSetAppearance = jest.fn(async () => {});
let mockAppearance: 'system' | 'light' | 'dark';
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({ appearance: mockAppearance, setAppearance: mockSetAppearance }),
}));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));

beforeEach(() => {
  mockReplace.mockClear();
  mockSetAppearance.mockClear();
  mockAppearance = 'system';
});

test('four tabs, with the current one announced as selected', async () => {
  await render(<TabBar active="notes" />);
  for (const key of ['home', 'documents', 'notes', 'spaces']) {
    expect(screen.getByTestId(`tab-${key}`).props.accessibilityRole).toBe('tab');
  }
  expect(screen.getByTestId('tab-notes').props.accessibilityState).toEqual({ selected: true });
  expect(screen.getByTestId('tab-documents').props.accessibilityState).toEqual({ selected: false });
  expect(screen.queryByTestId('tab-folders')).toBeNull();
});

test('tapping another tab replaces the screen; tapping the current one does nothing', async () => {
  await render(<TabBar active="documents" />);
  await fireEvent.press(screen.getByTestId('tab-documents'));
  expect(mockReplace).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('tab-spaces'));
  expect(mockReplace).toHaveBeenCalledWith('/spaces');
});

test('the appearance button changes the shared preference without switching tabs', async () => {
  mockAppearance = 'light';
  await render(<TabBar active="spaces" />);
  const toggle = screen.getByRole('button', { name: strings.home.appearance });
  expect(toggle.props.accessibilityValue).toEqual({ text: strings.home.appearances.light });
  await fireEvent.press(toggle);
  expect(mockSetAppearance).toHaveBeenCalledWith('dark');
  expect(mockReplace).not.toHaveBeenCalled();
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
