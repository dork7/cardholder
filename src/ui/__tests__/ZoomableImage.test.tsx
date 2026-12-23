import '../../../test/setupGestures';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { StyleSheet } from 'react-native';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { setUpTests } from 'react-native-reanimated';
import { strings } from '../../strings';
import { ZoomableImage } from '../ZoomableImage';

setUpTests();
// Reanimated's public declaration describes the web stub, but Jest uses its native matcher helper.
const { getAnimatedStyle } = jest.requireActual<{
  getAnimatedStyle(node: ReturnType<typeof screen.getByTestId>): unknown;
}>('react-native-reanimated');

const photo = () => screen.getByLabelText('Document front');

async function layout(width: number, height: number) {
  await fireEvent(screen.getByTestId('zoomable-image-viewport'), 'layout', {
    nativeEvent: { layout: { width, height } },
  });
}

async function load(width: number, height: number) {
  await fireEvent(photo(), 'load', { nativeEvent: { source: { width, height } } });
}

async function doubleTap() {
  await act(() => fireGestureHandler(getByGestureTestId('image-double-tap'), [{ state: State.ACTIVE }]));
  await act(() => jest.advanceTimersByTime(400));
}

async function drag(x: number, y: number) {
  await act(() => fireGestureHandler(getByGestureTestId('image-pan'), [
    { state: State.ACTIVE, x: 150, y: 300, numberOfPointers: 1 },
    { state: State.ACTIVE, x: 150 + x, y: 300 + y, numberOfPointers: 1 },
  ]));
}

async function pinch(scale: number) {
  await act(() => fireGestureHandler(getByGestureTestId('image-pinch'), [
    { state: State.ACTIVE, scale: 1, numberOfPointers: 2 },
    { state: State.ACTIVE, scale, numberOfPointers: 2 },
  ]));
  await act(() => jest.advanceTimersByTime(50));
}

function expectTransform(x: number, y: number, scale: number) {
  expect(getAnimatedStyle(screen.getByTestId('zoomable-image-transform'))).toMatchObject({
    transform: [{ translateX: x }, { translateY: y }, { scale }],
  });
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function showPhoto() {
  return render(
    <GestureHandlerRootView>
      <ZoomableImage uri="photo.jpg" accessibilityLabel="Document front" />
    </GestureHandlerRootView>,
  );
}

test('a single tap opens the document when an open action is provided', async () => {
  const onPress = jest.fn();
  await render(<GestureHandlerRootView><ZoomableImage uri="photo.jpg" accessibilityLabel="Document front" onPress={onPress} /></GestureHandlerRootView>);
  await act(() => fireGestureHandler(getByGestureTestId('image-single-tap'), [{ state: State.ACTIVE }]));
  await act(() => jest.advanceTimersByTime(400));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test('a double-tap allows dragging at the same zoom and Fit to screen recenters the photo', async () => {
  await showPhoto();
  await layout(300, 600);
  await load(600, 1200);

  await drag(40, -50);
  expectTransform(0, 0, 1);
  await doubleTap();
  const fit = screen.getByRole('button', { name: strings.card.fitToScreen });
  expect(StyleSheet.flatten(fit.parent?.props.style).position).toBeUndefined();
  await drag(40, -50);
  expectTransform(40, -50, 2.5);
  await drag(-10, 30);
  expectTransform(30, -20, 2.5);

  await fireEvent.press(screen.getByRole('button', { name: strings.card.fitToScreen }));
  // Fit must begin from the panned position; resetting offset first is a visible jump.
  expectTransform(30, -20, 2.5);
  await act(() => jest.advanceTimersByTime(400));
  expectTransform(0, 0, 1);
  expect(screen.queryByRole('button', { name: strings.card.fitToScreen })).toBeNull();
  await doubleTap();
  expectTransform(0, 0, 2.5);
  await doubleTap();
  expectTransform(0, 0, 1);
});

test('a pinch zoom preserves magnification while panning to the bounds and clamps when zooming out', async () => {
  await showPhoto();
  await layout(600, 300);
  await load(1200, 600);

  await pinch(6);
  expectTransform(0, 0, 4);
  await drag(1500, -1500);
  expectTransform(900, -450, 4);
  await drag(-15, 15);
  expectTransform(885, -435, 4);

  await pinch(0.5);
  expectTransform(300, -150, 2);
  await pinch(0.1);
  expectTransform(0, 0, 1);
  expect(screen.queryByRole('button', { name: strings.card.fitToScreen })).toBeNull();
});

test('a viewport resize clamps to the contained photo without restoring an old offset', async () => {
  await showPhoto();
  await layout(600, 300);
  await load(1200, 600);
  await doubleTap();
  await drag(-1000, 1000);
  expectTransform(-450, 225, 2.5);

  await layout(300, 600);
  await act(() => jest.advanceTimersByTime(50));
  expectTransform(-225, 0, 2.5);
  await drag(1000, 1000);
  expectTransform(225, 0, 2.5);

  await layout(600, 300);
  await act(() => jest.advanceTimersByTime(50));
  expectTransform(225, 0, 2.5);
});

test('a portrait viewport shortened by Show controls still reaches the visible photo edges', async () => {
  await showPhoto();
  await layout(300, 360);
  await load(300, 600);
  await doubleTap();
  await drag(0, -1000);
  expectTransform(0, -270, 2.5);
  await drag(0, 2000);
  expectTransform(0, 270, 2.5);
});

test('finishing a near-fit pinch restores paging and the centered photo', async () => {
  const onZoomChange = jest.fn();
  await render(
    <GestureHandlerRootView>
      <ZoomableImage uri="photo.jpg" accessibilityLabel="Document front" onZoomChange={onZoomChange} />
    </GestureHandlerRootView>,
  );
  await layout(300, 600);
  await load(300, 600);
  await act(() => fireGestureHandler(getByGestureTestId('image-pinch'), [
    { state: State.ACTIVE, scale: 1, numberOfPointers: 2 },
    { state: State.ACTIVE, scale: 1.01, numberOfPointers: 2 },
    { state: State.END, scale: 1.01, numberOfPointers: 2 },
  ]));
  await act(() => jest.advanceTimersByTime(400));
  expectTransform(0, 0, 1);
  expect(onZoomChange).toHaveBeenLastCalledWith(false);
});
