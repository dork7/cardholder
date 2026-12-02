import { render, screen } from '@testing-library/react-native';
import { planShortcuts, shortcutHref } from '../../shortcuts/quickActions';
import { TabBar } from '../TabBar';

jest.mock('../../app/AppProvider', () => ({ useApp: () => ({ appearance: 'system' }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn() }) }));
jest.mock('expo-quick-actions', () => ({ maxCount: 4, setItems: jest.fn() }));

// With NOTES_ENABLED off (the shipped setting) notes have no way in.
test('the tab bar has no Notes tab', async () => {
  await render(<TabBar active="home" />);
  for (const key of ['home', 'documents', 'spaces']) expect(screen.getByTestId(`tab-${key}`)).toBeTruthy();
  expect(screen.queryByTestId('tab-notes')).toBeNull();
});

test('the launcher offers no New note shortcut and refuses its route', () => {
  expect(planShortcuts([]).map((a) => a.id)).toEqual(['add']);
  expect(shortcutHref({ id: 'note', title: '', params: { href: '/note/new' } })).toBeNull();
});
