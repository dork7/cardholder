import { act, renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { ReactNode, useSyncExternalStore } from 'react';
import { Text } from 'react-native';
import * as RootLayout from '../../../app/_layout';

// The real root layout and its navigator, with everything around the navigator stubbed out.
const mockBoot = { status: 'ready', changed: () => {} };
const mockUseStatus = () => useSyncExternalStore(
  (changed) => {
    mockBoot.changed = changed;
    return () => {};
  },
  () => mockBoot.status,
);
jest.mock('expo-font', () => ({ useFonts: () => [true] }));
jest.mock('expo-screen-orientation', () => ({ lockAsync: async () => {}, OrientationLock: {} }));
jest.mock('../AppProvider', () => ({
  AppProvider: ({ children }: { children: ReactNode }) => children,
  useApp: () => ({ appLock: false }),
  useBoot: () => ({ phase: { status: mockUseStatus() } }),
}));
jest.mock('../BootScreen', () => ({ BootScreen: () => null }));
jest.mock('../useLaunchLinks', () => ({ useLaunchLinks: () => {} }));
jest.mock('../removeModelFiles', () => ({ removeModelFiles: () => {} }));
jest.mock('../../backup/androidAutoBackup', () => ({}));
jest.mock('../../security/AppLockGate', () => ({ AppLockGate: ({ children }: { children: ReactNode }) => children }));
jest.mock('../../share/ShareInReceiver', () => ({ ShareInReceiver: () => null }));
jest.mock('../../diagnostics/CrashPrompt', () => ({ CrashPrompt: () => null }));
jest.mock('../../diagnostics/install', () => ({ installDiagnostics: () => {} }));
jest.mock('../../reminders/scheduler', () => ({ setupNotifications: async () => {} }));
jest.mock('../../ui/PrivacyShield', () => ({ PrivacyShield: () => null }));

const routes = {
  _layout: RootLayout,
  index: () => <Text>Home</Text>,
  documents: () => <Text>Documents</Text>,
  'edit/[id]': () => <Text>Editor</Text>,
  'card/[id]': () => <Text>Document</Text>,
};

// The layout names every screen of the app; the ones not stubbed above are only warned about.
beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => {
  mockBoot.status = 'ready';
  jest.restoreAllMocks();
  jest.useRealTimers();
});

// The Android home screen widget's links (CardsWidgetProvider.kt), and the edit link.
test.each([
  ['/edit/new', 'Editor'],
  ['/edit/id_1', 'Editor'],
  ['/card/id_1', 'Document'],
])('when %s starts the app, going back leads to Home', async (initialUrl, shown) => {
  await renderRouter(routes, { initialUrl });
  expect(screen.getByText(shown)).toBeTruthy();

  await act(async () => router.back());

  expect(screen).toHavePathname('/');
  expect(router.canGoBack()).toBe(false);
});

test('Home is still under the link when the documents open after the first render', async () => {
  mockBoot.status = 'loading';
  await renderRouter(routes, { initialUrl: '/edit/new' });
  expect(screen.queryByText('Editor')).toBeNull();

  mockBoot.status = 'ready';
  await act(async () => mockBoot.changed());
  expect(screen.getByText('Editor')).toBeTruthy();
  await act(async () => router.back());
  expect(screen).toHavePathname('/');
});

test('a normal launch opens Home with nothing under it', async () => {
  await renderRouter(routes, { initialUrl: '/' });
  expect(screen.getByText('Home')).toBeTruthy();
  expect(router.canGoBack()).toBe(false);
});

test('opening a screen from another one goes back to that one, not to Home', async () => {
  await renderRouter(routes, { initialUrl: '/' });
  await act(async () => router.push('/documents'));
  await act(async () => router.push('/edit/new'));
  await act(async () => router.back());
  expect(screen).toHavePathname('/documents');
});
