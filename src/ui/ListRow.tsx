import { ReactNode } from 'react';
import { AccessibilityActionEvent, AccessibilityActionInfo, AccessibilityState, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from './Text';
import { SPACE, TYPE, useTheme } from './theme';

export interface ListRowProps {
  title: string;
  // Lines under the title: the meta line ("ID · Expires in 9 days"), a snippet, a hint.
  supporting?: ReactNode;
  // Before the text: a thumbnail, an icon, the selection mark.
  leading?: ReactNode;
  // A separate control after the row (Pin), with its own touch target.
  trailing?: ReactNode;
  // The row opens something: a chevron at the end says so.
  chevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  // Chosen while selecting: tinted, on top of the selection mark in `leading`.
  selected?: boolean;
  // A hairline above the row, for every row after the first in a group.
  divider?: boolean;
  titleLines?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// The app's one list row, for Documents, Spaces, Search and Settings: leading, a title with supporting
// text, then a chevron or a trailing control. The whole row is one button, at least 56 dp tall.
export function ListRow({
  title, supporting, leading, trailing, chevron, onPress, onLongPress, selected, divider, titleLines = 2, disabled,
  accessibilityLabel, accessibilityHint, accessibilityState, accessibilityActions, onAccessibilityAction, style, testID,
}: ListRowProps) {
  const theme = useTheme();
  return <View style={[styles.row, divider && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border }, style]}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={accessibilityState}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      style={({ pressed }) => [styles.main, { backgroundColor: selected ? theme.bannerBg : 'transparent', opacity: pressed ? 0.7 : 1 }]}
    >
      {leading}
      <View style={styles.text}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={titleLines}>{title}</Text>
        {supporting}
      </View>
      {chevron && (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
          <Path d="M9 6l6 6-6 6" stroke={theme.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      )}
    </Pressable>
    {trailing}
  </View>;
}

// The usual supporting line: secondary size, muted.
export function RowSupport({ children, lines = 1, color }: { children: ReactNode; lines?: number; color?: string }) {
  const theme = useTheme();
  return <Text style={{ color: color ?? theme.muted, fontSize: TYPE.secondary }} numberOfLines={lines}>{children}</Text>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: 56, paddingVertical: SPACE.sm },
  text: { flex: 1, minWidth: 0, gap: SPACE.xxs },
  title: { fontSize: TYPE.body, fontWeight: '600' },
});
