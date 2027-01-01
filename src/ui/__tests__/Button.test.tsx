import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Button } from '../Button';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

// The page the button sits on.
const PAPER = { light: '#F3EFE7', dark: '#171E1B' } as const;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('the test harness really switches themes', async () => {
  mockScheme = 'dark';
  await render(<Button label="Go" onPress={() => {}} />);
  expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Go' }).props.style).backgroundColor).toBe('#F2643A');
});

test('a button has fluid corners and a sentence-case label', async () => {
  mockScheme = 'light';
  await render(<Button label="Save card" onPress={() => {}} />);
  const style = StyleSheet.flatten(screen.getByRole('button', { name: 'Save card' }).props.style);
  expect(style.borderRadius).toBe(30);
  const label = StyleSheet.flatten(screen.getByText('Save card').props.style);
  expect(label.textTransform).toBeUndefined();
});

describe.each(['light', 'dark'] as const)('%s theme', (scheme) => {
  test.each(['secondary', 'danger'] as const)('%s button boundary meets 3:1 non-text contrast', async (variant) => {
    mockScheme = scheme;
    await render(<Button label="Go" variant={variant} onPress={() => {}} />);
    const style = StyleSheet.flatten(screen.getByRole('button', { name: 'Go' }).props.style);
    expect(style.borderWidth).toBe(1);
    expect(contrast(style.borderColor as string, PAPER[scheme])).toBeGreaterThanOrEqual(3);
  });
});

test('only a button that must be held has the fill that shows the hold', async () => {
  await render(<Button label="Go" onPress={() => {}} testID="tap" />);
  expect(screen.queryByTestId('tap-fill')).toBeNull();
  await render(<Button label="Hold" onPress={() => {}} onLongPress={() => {}} testID="hold" />);
  // Empty until it is pressed.
  expect(StyleSheet.flatten(screen.getByTestId('hold-fill').props.style).width).toBe('0%');
});

test.each(['light', 'dark'] as const)('a primary label reaches 4.5:1 on its orange fill (%s)', async (scheme) => {
  mockScheme = scheme;
  await render(<Button label="Save" onPress={() => {}} />);
  const fill = StyleSheet.flatten(screen.getByRole('button', { name: 'Save' }).props.style).backgroundColor as string;
  const label = StyleSheet.flatten(screen.getByText('Save').props.style).color as string;
  expect(contrast(label, fill)).toBeGreaterThanOrEqual(4.5);
});
