import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from './theme';
import { useTooltip } from './Tooltip';
import { RetroIcon } from './RetroIcon';

export interface FabProps {
  label: string;
  onPress: () => void;
  testID?: string;
}

// The orange add action sits beside the tab bar's pill.
export function Fab({ label, onPress, testID, size = 72 }: FabProps & { size?: number }) {
  const theme = useTheme();
  const { ref, onLongPress, tooltip } = useTooltip(label);
  return (
    <View style={{ width: size, height: size }}>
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
        <RetroIcon name="plus" size={32} color={theme.dock.onAction} />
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
    shadowOpacity: 0.35,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
});
