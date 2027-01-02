import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import FeedbackScreen from '../../../app/feedback';
import { strings } from '../../strings';
import { CrashPrompt } from '../CrashPrompt';
import { dismissCrash, setPendingCrash } from '../crashes';
import { createMemoryDiagnosticsFiles } from '../files';

jest.mock('../../ui/dialog', () => require('../../../test/dialogAsAlert').dialogAsAlert());

let mockCrashParam: string | undefined;
const mockShare = jest.fn(async (_text: string) => {});
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ crash: mockCrashParam }),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock('../send', () => ({
  shareFeedback: (text: string) => mockShare(text),
  reportContext: () => ({ appVersion: '1.27.0', build: '', platform: 'Android', osVersion: '16', device: 'Test phone' }),
}));

const crash = {
  record: {
    at: 1_794_000_000_000,
    kind: 'native' as const,
    message: 'Failed to open Private-visa.jpg',
    detail: 'Sensitive text\n  at com.hamza.cardholder.MainActivity.onCreate(MainActivity.kt:19)',
  },
  prompted: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCrashParam = undefined;
  dismissCrash();
});
afterEach(() => jest.restoreAllMocks());

test('preview and share contain exactly the typed message when diagnostics are off', async () => {
  await render(<FeedbackScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: strings.feedback.kinds.bug }));
  await fireEvent.changeText(screen.getByTestId('feedback-message'), 'The preview closed.');
  await fireEvent.press(screen.getByRole('button', { name: strings.feedback.preview }));
  expect(mockShare).not.toHaveBeenCalled();
  const preview = screen.getByTestId('feedback-preview').props.children;
  expect(preview).toBe('Doc Keeper · Bug\n\nThe preview closed.');
  await fireEvent.press(screen.getByRole('button', { name: strings.feedback.share }));
  expect(mockShare).toHaveBeenCalledWith(preview);
});

test('a crash prompt opens the form with optional, filtered crash details', async () => {
  const prompt = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  setPendingCrash(createMemoryDiagnosticsFiles(), crash);
  await render(<CrashPrompt />);
  expect(prompt).toHaveBeenCalledWith(strings.feedback.crashTitle, strings.feedback.crashBody, expect.any(Array));
  await act(async () => prompt.mock.calls[0][2]?.find(({ text }) => text === strings.feedback.addDetails)?.onPress?.());
  expect(mockPush).toHaveBeenCalledWith('/feedback?crash=1');

  mockCrashParam = '1';
  await screen.rerender(<FeedbackScreen />);
  expect(screen.getByTestId('feedback-diagnostics').props.value).toBe(true);
  await fireEvent.changeText(screen.getByTestId('feedback-message'), 'It stopped just after launch.');
  await fireEvent.press(screen.getByRole('button', { name: strings.feedback.preview }));
  const body = screen.getByTestId('feedback-preview').props.children as string;
  expect(body).toContain('Doc Keeper · Crash');
  expect(body).toContain('Test phone, Android 16');
  expect(body).toContain('MainActivity.onCreate');
  expect(body).not.toMatch(/Private-visa|Sensitive text/);
  await fireEvent.press(screen.getByRole('button', { name: strings.feedback.edit }));
  await fireEvent(screen.getByTestId('feedback-diagnostics'), 'valueChange', false);
  await fireEvent.press(screen.getByRole('button', { name: strings.feedback.preview }));
  expect(screen.getByTestId('feedback-preview').props.children).not.toContain('Last unexpected close');
});
