import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ShareWatermarkSheet } from '../ShareWatermarkSheet';

const mockSaved = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
  getItemAsync: async (key: string) => mockSaved.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockSaved.set(key, value); },
}));

beforeEach(() => mockSaved.clear());

test('selects several saved watermarks and offers plain Quick share', async () => {
  mockSaved.set('shareWatermarks', JSON.stringify(['For Alice', '2026 only']));
  const onShare = jest.fn();
  const onQuickShare = jest.fn();
  await render(<ShareWatermarkSheet visible onClose={() => {}} onShare={onShare} onQuickShare={onQuickShare} />);
  await screen.findByRole('button', { name: 'For Alice' });
  await fireEvent.press(screen.getByRole('button', { name: 'For Alice' }));
  await fireEvent.press(screen.getByRole('button', { name: '2026 only' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Share with watermark' }));
  expect(onShare).toHaveBeenCalledWith(['For Alice', '2026 only']);
  await fireEvent.press(screen.getByRole('button', { name: 'Quick share' }));
  expect(onQuickShare).toHaveBeenCalledTimes(1);
});

test('saves entered text for later and selects it for sharing', async () => {
  const onShare = jest.fn();
  await render(<ShareWatermarkSheet visible onClose={() => {}} onShare={onShare} onQuickShare={() => {}} />);
  await fireEvent.changeText(screen.getByLabelText('Watermark text'), '  Confidential  ');
  await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confidential' }).props.accessibilityState.selected).toBe(true));
  await fireEvent.press(screen.getByRole('button', { name: 'Share with watermark' }));
  expect(onShare).toHaveBeenCalledWith(['Confidential']);
  expect(mockSaved.get('shareWatermarks')).toBe('["Confidential"]');
});
