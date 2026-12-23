import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { CardPicture, sidewaysBox } from '../CardPicture';

let mockReducedMotion = false;
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated'),
  useReducedMotion: () => mockReducedMotion,
}));

test('a turned picture is the slot with width and height swapped, centred on it', () => {
  // A 300 × 189 landscape slot: the picture is 189 wide and 300 tall before its quarter turn.
  expect(sidewaysBox({ width: 300, height: 189 })).toEqual({ width: 189, height: 300, left: 55.5, top: -55.5 });
});

const sourceOf = (testID: string) => screen.queryByTestId(testID)?.props.source?.[0]?.uri;

test('the sharp picture is laid over the thumbnail, and dropping it leaves the thumbnail in place', async () => {
  await render(<CardPicture uri="thumb" sharpUri="full" vertical={false} />);
  expect(sourceOf('card-picture')).toBe('thumb');
  expect(sourceOf('card-picture-sharp')).toBe('full');

  await screen.rerender(<CardPicture uri="thumb" sharpUri={null} vertical={false} />);
  expect(sourceOf('card-picture')).toBe('thumb');
  expect(sourceOf('card-picture-sharp')).toBeUndefined();
});

test('a loading slot has a blurred placeholder and keeps its geometry when the photo fades in', async () => {
  await render(<CardPicture uri={null} vertical={false} radius={20} />);
  const pending = screen.getByTestId('card-picture').props;
  expect(pending.placeholder[0].uri).toMatch(/^blurhash:/);
  expect(sourceOf('card-picture')).toBeUndefined();
  await screen.rerender(<CardPicture uri="thumb" vertical={false} radius={20} />);
  const loaded = screen.getByTestId('card-picture').props;
  expect(sourceOf('card-picture')).toBe('thumb');
  expect(loaded.transition).toMatchObject({ duration: 150, skipOnCacheHit: 'memory' });
  expect(StyleSheet.flatten(loaded.style)).toEqual(StyleSheet.flatten(pending.style));
  expect(StyleSheet.flatten(loaded.style)).toMatchObject({ borderRadius: 20 });
});

test('Reduce Motion swaps the photo instantly', async () => {
  mockReducedMotion = true;
  try {
    await render(<CardPicture uri="thumb" vertical={false} />);
    expect(screen.getByTestId('card-picture').props.transition).toMatchObject({ duration: 0 });
  } finally {
    mockReducedMotion = false;
  }
});


test('blur covers both thumbnail and sharp layers and can be switched off', async () => {
  await render(<CardPicture uri="thumb" sharpUri="full" vertical={false} blurPreview />);
  expect(screen.getByTestId('card-picture').props.blurRadius).toBeGreaterThan(0);
  expect(screen.getByTestId('card-picture-sharp').props.blurRadius).toBeGreaterThan(0);
  await screen.rerender(<CardPicture uri="thumb" sharpUri="full" vertical={false} />);
  expect(screen.getByTestId('card-picture').props.blurRadius).toBe(0);
  expect(screen.getByTestId('card-picture-sharp').props.blurRadius).toBe(0);
});
