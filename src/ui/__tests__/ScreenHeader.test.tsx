import { fireEvent, render, screen } from '@testing-library/react-native';
import { strings } from '../../strings';
import { ScreenHeader } from '../ScreenHeader';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 30, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../AppearanceToggle', () => {
  const { View } = jest.requireActual('react-native');
  return { AppearanceToggle: () => <View testID="appearance-toggle" /> };
});

test('a pushed screen gets the compact header: the round back button, then the title, clear of the status bar', async () => {
  const back = jest.fn();
  await render(<ScreenHeader title="Recently deleted" onBack={back} insetTop />);
  expect(screen.getByRole('header', { name: 'Recently deleted' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: strings.common.back }));
  expect(back).toHaveBeenCalled();
  expect(screen.getByTestId('screen-header')).toHaveStyle({ paddingTop: 38 });
});

test('the first screen in a stack has no back button', async () => {
  await render(<ScreenHeader title="Import" />);
  expect(screen.queryByTestId('screen-back')).toBeNull();
});

test('a root screen gets the large title with the appearance toggle', async () => {
  await render(<ScreenHeader variant="large" title="Your spaces" />);
  expect(screen.getByRole('header', { name: 'Your spaces' })).toBeTruthy();
  expect(screen.getByTestId('appearance-toggle')).toBeTruthy();
});
