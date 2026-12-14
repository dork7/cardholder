import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { ActionFooter, Panel, Screen } from '../Surface';
import { TYPE } from '../theme';
import { Text } from '../Text';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

const panelStyle = () => StyleSheet.flatten(screen.getByTestId('panel').props.style);

test.each([
  ['light', '#FFFFFF'],
  ['dark', '#252D29'],
] as const)('in %s mode a panel is a rounded glass surface', async (scheme, surface) => {
  mockScheme = scheme;
  await render(
    <Screen>
      <Panel testID="panel">
        <Text>Inside</Text>
      </Panel>
    </Screen>,
  );
  expect(panelStyle().backgroundColor).toBe(surface);
  expect(panelStyle().borderRadius).toBe(22);
  expect(screen.getByText('Inside')).toBeTruthy();
});

test('a panel has the prototype white 1 px border and soft shadow', async () => {
  mockScheme = 'light';
  await render(<Screen><Panel testID="panel"><Text>x</Text></Panel></Screen>);
  expect(panelStyle().borderWidth).toBe(1);
  expect(panelStyle().shadowOpacity).toBeLessThan(0.05);
});

test('screen content sits in an entrance wrapper and the title is 31', async () => {
  mockScheme = 'light';
  await render(<Screen><Text>Inside</Text></Screen>);
  expect(screen.getByTestId('screen-content')).toBeTruthy();
  expect(TYPE.title).toBe(31);
});

test('Android screen content has no entrance animation so the first FAB tap is hittable', async () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  try {
    await render(<Screen><Text>Inside</Text></Screen>);
    expect(screen.getByTestId('screen-content').props.entering).toBeUndefined();
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
  }
});

test('an action footer uses the page colour', async () => {
  mockScheme = 'dark';
  await render(<Screen><ActionFooter testID="footer"><Text>Save</Text></ActionFooter></Screen>);
  expect(StyleSheet.flatten(screen.getByTestId('footer').props.style).backgroundColor).toBe('#171E1B');
});

test('the page uses a solid cream background without a gradient wash', async () => {
  mockScheme = 'light';
  await render(<Screen><Text>x</Text></Screen>);
  expect(screen.queryByTestId('screen-wash')).toBeNull();
});
