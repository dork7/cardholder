import { Pressable, StyleSheet } from 'react-native';
import { RetroIcon } from './RetroIcon';
import { useApp } from '../app/AppProvider';
import { strings } from '../strings';
import { nextAppearance } from './appearance';
import { RADIUS, useTheme } from './theme';
import { useTooltip } from './Tooltip';

// Cycles System → Light → Dark. The icon shows the current choice, not the one a tap leads to.
export function AppearanceToggle({ placement = 'header' }: { placement?: 'header' | 'tabBar' }) {
  const inTabBar = placement === 'tabBar';
  const { appearance, setAppearance } = useApp();
  const theme = useTheme();
  const { ref, onLongPress, tooltip } = useTooltip(`${strings.home.appearance}: ${strings.home.appearances[appearance]}`);
  const change = () =>
    setAppearance(nextAppearance(appearance)).catch((e) => console.warn('Saving appearance failed', e));

  return (
    <Pressable
      ref={ref}
      onPress={change}
      onLongPress={onLongPress}
      hitSlop={inTabBar ? undefined : 8}
      accessibilityRole="button"
      accessibilityLabel={strings.home.appearance}
      accessibilityValue={{ text: strings.home.appearances[appearance] }}
      accessibilityHint={strings.home.appearanceHint}
      testID={inTabBar ? 'tab-bar-appearance-toggle' : 'appearance-toggle'}
      style={({ pressed }) => [styles.button, inTabBar
        ? styles.tabBarButton
        : { backgroundColor: theme.glassStrong }, { opacity: pressed ? 0.6 : 1 }]}
    >
      <RetroIcon name="appearance" size={24} appearance={appearance} color={inTabBar ? theme.dock.idle : undefined} />
      {tooltip}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Inside the dark pill: no fill of its own, round like the tabs beside it.
  tabBarButton: { width: 48, height: 48, borderRadius: RADIUS.pill },
  // In a header: the same 48 dp circle as the search and settings buttons beside it (audit UX-15).
  button: { width: 48, height: 48, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
});
