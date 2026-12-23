import { ReactNode } from 'react';
import { LayoutChangeEvent, Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { ENTRANCE } from './motion';
import { RADIUS, SHADOW, useTheme } from './theme';

// The page every screen sits on. Its content fades and rises in once; Reduce Motion skips
// the movement. On Android the content
// enters without animation: an animated ancestor can delay hit testing of the + button after a tab switch (#47).
export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  // Children sit in the entrance wrapper, so the layout of a screen's own children (gap, direction,
  // alignment) applies there; spacing and everything else stays on the page.
  const { gap, rowGap, columnGap, flexDirection, alignItems, justifyContent, ...page } = StyleSheet.flatten(style) ?? {};
  const layout = { gap, rowGap, columnGap, flexDirection, alignItems, justifyContent };
  return <View style={[styles.screen, { backgroundColor: theme.bg }, page]}>
    <Animated.View testID="screen-content" entering={reduceMotion || Platform.OS === 'android' ? undefined : ENTRANCE} style={[styles.content, layout]}>{children}</Animated.View>
  </View>;
}

export function GlassSurface({ children, style, strong = false, testID }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; strong?: boolean; testID?: string;
}) {
  const theme = useTheme();
  return (
    <View testID={testID} style={[styles.glass, { backgroundColor: strong ? theme.glassStrong : theme.glass, borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

interface PanelProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  opaque?: boolean;
  testID?: string;
  onLayout?: (e: LayoutChangeEvent) => void;
}

export function Panel({ children, style, radius = RADIUS.none, opaque = false, testID, onLayout }: PanelProps) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      onLayout={onLayout}
      style={[
        styles.panel,
        { borderRadius: radius === RADIUS.none ? RADIUS.md : radius, backgroundColor: opaque ? theme.surface : theme.glassStrong,
          borderColor: theme.border, ...(opaque && { elevation: 0, shadowOpacity: 0 }) },
        style,
      ]}
    >
      {children}
    </View>
  );
}

// Sticky action footer for editors, using the page colour.
export function ActionFooter({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={[styles.footer, { backgroundColor: theme.bg, borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  // Android draws elevation under the whole view, so on these see-through surfaces the shadow shows
  // through as a grey frame around a lighter inset box. Android keeps the border; iOS keeps the shadow.
  panel: { borderWidth: 1, overflow: 'hidden', ...SHADOW.soft, ...(Platform.OS === 'android' && { elevation: 0 }) },
  glass: { borderWidth: 1, borderRadius: RADIUS.lg, overflow: 'hidden', ...SHADOW.heavy, ...(Platform.OS === 'android' && { elevation: 0 }) },
});
