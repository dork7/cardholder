import { fireEvent, render, screen } from '@testing-library/react-native';
import { strings } from '../../strings';
import { WidgetSettings } from '../WidgetSettings';

const mockIsSupported = jest.fn();
const mockRequest = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});
jest.mock('../homeWidget', () => ({
  isHomePinSupported: () => mockIsSupported(),
  requestHomePin: () => mockRequest(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockIsSupported.mockReturnValue(true);
});

test('asks the launcher to pin the widget', async () => {
  mockRequest.mockResolvedValue(true);
  await render(<WidgetSettings />);
  await fireEvent.press(screen.getByRole('button', { name: strings.widget.addToHome }));
  expect(mockRequest).toHaveBeenCalledTimes(1);
});

test('gives manual instructions when the launcher cannot pin', async () => {
  mockIsSupported.mockReturnValue(false);
  await render(<WidgetSettings />);
  expect(screen.getByText(strings.widget.addManually)).toBeTruthy();
  expect(screen.queryByRole('button', { name: strings.widget.addToHome })).toBeNull();
});

test('falls back to manual instructions if the launcher rejects the request', async () => {
  mockRequest.mockResolvedValue(false);
  await render(<WidgetSettings />);
  await fireEvent.press(screen.getByRole('button', { name: strings.widget.addToHome }));
  expect(await screen.findByText(strings.widget.addManually)).toBeTruthy();
});
