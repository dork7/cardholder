import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from './theme';
import { useTooltip } from './Tooltip';
import { RetroIcon } from './RetroIcon';

export interface FabProps {
  label: string;
  onPress: () => void;
  testID?: string;
}

// The round coral "+" that sits beside the tab bar's pill, as tall as the pill, with a short coral
// glow underneath. The tab bar places it; screens pass it in as the bar's action.
export function Fab({ label, onPress, testID, size = 64 }: FabProps & { size?: number }) {
  const theme = useTheme();
  const { ref, onLongPress, tooltip } = useTooltip(label);
  return (
    <View style={{ width: size, height: size }}>
      <View pointerEvents="none" style={[styles.glow, { backgroundColor: theme.dock.action }]} />
      <Pressable
        ref={ref}
        onLongPress={onLongPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => [styles.base, {
          borderRadius: size / 2,
          backgroundColor: theme.dock.action,
          shadowColor: theme.dock.action,
          opacity: pressed ? 0.8 : 1,
        }]}
      >
        <RetroIcon name="plus" size={28} color={theme.dock.onAction} />
        {tooltip}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  // The reference's coral underline: a soft bar just below the circle.
  glow: { position: 'absolute', bottom: -6, left: '25%', right: '25%', height: 5, borderRadius: 3, opacity: 0.45 },
});
