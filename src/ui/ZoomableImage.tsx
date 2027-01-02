import { Ref, useEffect, useImperativeHandle, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { Button } from './Button';
import { LoadingPhoto } from './LoadingPhoto';
import { strings } from '../strings';
import { Text } from './Text';
import { SPACE, useTheme } from './theme';

const MAX_ZOOM = 4;
const FIT_SNAP_ZOOM = 1.02;
// What a double-tap zooms to: enough to read the small print on an ID.
export const TAP_ZOOM = 2.5;

interface ZoomableImageProps {
  uri: string | null; // null while the picture is still being decrypted
  accessibilityLabel: string;
  onZoomChange?: (zoomed: boolean) => void;
  onPress?: () => void;
  // Full-screen viewers place Fit to screen with their own controls.
  fitRef?: Ref<() => void>;
}

type Size = { width: number; height: number };
type Point = { x: number; y: number };
const CENTER = { x: 0, y: 0 };

function boundedOffset({ width, height }: Size, aspect: number, zoom: number, { x, y }: Point): Point {
  'worklet';
  if (zoom <= 1 || aspect <= 0 || !width || !height) return CENTER;
  // "Contain" can leave empty space on either axis at fit. Only the enlarged photo counts.
  const fitWidth = Math.min(width, height * aspect);
  const fitHeight = fitWidth / aspect;
  const limitX = Math.max(0, (fitWidth * zoom - width) / 2);
  const limitY = Math.max(0, (fitHeight * zoom - height) / 2);
  return {
    x: Math.min(limitX, Math.max(-limitX, x)),
    y: Math.min(limitY, Math.max(-limitY, y)),
  };
}

// Fills its parent. Pinch to zoom, or double-tap to zoom in and back out, so a pinch is never the
// only way; screen readers get zoom in / zoom out as actions.
export function ZoomableImage({ uri, ...props }: ZoomableImageProps) {
  const theme = useTheme();
  if (!uri) {
    return (
      <View style={[styles.fill, styles.empty, { backgroundColor: theme.surface }]} accessibilityLabel={strings.card.loading} accessible>
        <LoadingPhoto uri={null} style={StyleSheet.absoluteFill} />
        <ActivityIndicator color={theme.accent} />
        <Text style={{ color: theme.muted }}>{strings.card.loading}</Text>
      </View>
    );
  }
  return <ZoomablePhoto key={uri} uri={uri} {...props} />;
}

function ZoomablePhoto({ uri, accessibilityLabel, fitRef, onZoomChange, onPress }: ZoomableImageProps & { uri: string }) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const zoom = useSharedValue(1);
  const pinchStart = useSharedValue(1);
  const panEnabled = useSharedValue(false);
  const viewport = useSharedValue<Size>({ width: 0, height: 0 });
  const aspect = useSharedValue(0);
  const offset = useSharedValue<Point>(CENTER);
  const previousTouch = useSharedValue<Point | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);

  const reportZoom = (zoomed: boolean) => {
    setIsZoomed(zoomed);
    onZoomChange?.(zoomed);
  };
  useEffect(() => () => onZoomChange?.(false), [onZoomChange]);

  const zoomTo = (value: number, animate = false) => {
    'worklet';
    zoom.value = value;
    const zoomed = value > 1;
    if (panEnabled.value !== zoomed) {
      panEnabled.value = zoomed;
      scheduleOnRN(reportZoom, zoomed);
    }
    const nextOffset = boundedOffset(viewport.value, aspect.value, value, offset.value);
    // Move the photo and change its scale together when fitting. Clearing the offset first
    // makes a panned photo jump to the centre before the scale animation begins.
    offset.value = animate && !reducedMotion && value === 1 ? withTiming(nextOffset) : nextOffset;
    scale.value = animate && !reducedMotion ? withTiming(value) : value;
  };
  const fitToScreen = () => scheduleOnUI(zoomTo, 1, true);
  useImperativeHandle(fitRef, () => fitToScreen);

  const pinch = usePinchGesture({
    testID: 'image-pinch',
    onActivate: () => {
      'worklet';
      cancelAnimation(scale);
      pinchStart.value = scale.value;
      zoomTo(pinchStart.value);
    },
    onUpdate: (event) => {
      'worklet';
      zoomTo(Math.min(MAX_ZOOM, Math.max(1, pinchStart.value * event.scale)));
    },
    onDeactivate: () => {
      'worklet';
      // Finger noise near 1x should not strand a PDF page with paging disabled.
      if (zoom.value <= FIT_SNAP_ZOOM) zoomTo(1, true);
    },
  });
  const pan = usePanGesture({
    testID: 'image-pan',
    enabled: panEnabled,
    maxPointers: 1,
    onTouchesDown: ({ numberOfTouches }) => {
      'worklet';
      if (numberOfTouches > 1) previousTouch.value = null;
    },
    onActivate: ({ x, y }) => {
      'worklet';
      previousTouch.value = { x, y };
    },
    onUpdate: ({ x, y, numberOfPointers }) => {
      'worklet';
      if (!panEnabled.value || numberOfPointers !== 1) {
        previousTouch.value = null;
        return;
      }
      // Local coordinates follow the finger even when the viewer has rotated the viewport.
      const previous = previousTouch.value;
      previousTouch.value = { x, y };
      if (!previous) return;
      const current = offset.value;
      offset.value = boundedOffset(viewport.value, aspect.value, zoom.value, {
        x: current.x + x - previous.x,
        y: current.y + y - previous.y,
      });
    },
  });
  const toggle = useTapGesture({
    testID: 'image-double-tap',
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      zoomTo(zoom.value > 1 ? 1 : TAP_ZOOM, true);
    },
  });
  const open = useTapGesture({
    testID: 'image-single-tap',
    enabled: !!onPress,
    numberOfTaps: 1,
    onActivate: () => {
      'worklet';
      if (onPress) scheduleOnRN(onPress);
    },
  });
  const dragOrToggle = useCompetingGestures(pan, toggle, open);
  const gesture = useSimultaneousGestures(pinch, dragOrToggle);

  const resizeViewport = (size: Size) => {
    'worklet';
    viewport.value = size;
    offset.value = boundedOffset(size, aspect.value, zoom.value, offset.value);
  };
  const sizePhoto = (size: Size) => {
    'worklet';
    aspect.value = size.height > 0 ? size.width / size.height : 0;
    offset.value = boundedOffset(viewport.value, aspect.value, zoom.value, offset.value);
  };

  const enlarged = useAnimatedStyle(() => {
    const value = scale.value;
    const { x, y } = boundedOffset(viewport.value, aspect.value, value, offset.value);
    return { transform: [{ translateX: x }, { translateY: y }, { scale: value }] };
  });

  return (
    <View style={styles.fill}>
      <GestureDetector gesture={gesture}>
        <View
          style={[styles.fill, styles.clip]}
          testID="zoomable-image-viewport"
          onLayout={({ nativeEvent: { layout: { width, height } } }) => scheduleOnUI(resizeViewport, { width, height })}
        >
          <Animated.View style={[styles.fill, enlarged]} testID="zoomable-image-transform">
            <LoadingPhoto
              uri={uri}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              onLoad={({ source: { width, height } }) => scheduleOnUI(sizePhoto, { width, height })}
              accessibilityLabel={accessibilityLabel}
              accessibilityHint={strings.card.zoomHint}
              accessibilityActions={[
                { name: 'zoomIn', label: strings.card.zoomIn },
                { name: 'zoomOut', label: strings.card.zoomOut },
              ]}
              onAccessibilityAction={({ nativeEvent: { actionName } }) => {
                if (actionName === 'zoomIn') scheduleOnUI(zoomTo, TAP_ZOOM, true);
                if (actionName === 'zoomOut') fitToScreen();
              }}
              accessible
            />
          </Animated.View>
        </View>
      </GestureDetector>
      {isZoomed && !fitRef && (
        <View style={styles.fit}>
          <Button variant="secondary" label={strings.card.fitToScreen} onPress={fitToScreen} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignSelf: 'stretch' },
  clip: { overflow: 'hidden' },
  fit: { alignSelf: 'center', paddingTop: SPACE.sm },
  empty: { alignItems: 'center', justifyContent: 'center', gap: SPACE.sm },
});
