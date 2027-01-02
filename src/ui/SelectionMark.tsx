import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { RADIUS, useTheme } from './theme';

// A leading circle on a row while selecting: an outline when not chosen, filled with a check when
// chosen, so selection never depends on the row's tint alone (WCAG 1.4.1). The row itself carries
// the `selected` state for screen readers, so the mark is hidden from them.
export function SelectionMark({ selected, testID }: { selected: boolean; testID?: string }) {
  const theme = useTheme();
  return <View testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[styles.mark, { borderColor: selected ? theme.accent : theme.rosette, backgroundColor: selected ? theme.accent : 'transparent' }]}>
    {selected && <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={theme.onAccent} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>}
  </View>;
}

const styles = StyleSheet.create({
  mark: { width: 24, height: 24, borderRadius: RADIUS.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
