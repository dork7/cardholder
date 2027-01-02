import { Pressable, StyleSheet } from 'react-native';
import { strings } from '../strings';
import { Button } from './Button';
import { BottomSheet } from './BottomSheet';
import { ActionIconName, RetroIcon, RetroIconName } from './RetroIcon';
import { Text } from './Text';
import { RADIUS, SPACE, TRACKING, TYPE, useTheme } from './theme';

export interface SheetAction {
  key: string;
  icon: ActionIconName | RetroIconName;
  label: string; // shown and spoken
  hint?: string;
  variant?: 'danger';
  separate?: boolean;
  onPress: () => void;
  testID?: string;
}

interface Props {
  visible: boolean;
  title: string;
  actions: readonly SheetAction[];
  onClose: () => void;
  testID?: string;
}

// A menu from the bottom, in the same sheet as the tag sheet: one full-width row per action, each
// with its icon and its full name, which wraps rather than being cut off at large text sizes.
// Picking a row closes the sheet first, then runs the action.
export function ActionSheet({ visible, title, actions, onClose, testID }: Props) {
  const theme = useTheme();
  return (
    <BottomSheet visible={visible} onClose={onClose} accessibilityRole="menu" style={styles.sheet} testID={testID}>
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
        {title}
      </Text>
      {actions.map((action) => {
        const color = action.variant === 'danger' ? theme.danger : theme.text;
        const outline = action.variant === 'danger' ? theme.danger : theme.rosette;
        return (
          <Pressable
            key={action.key}
            accessibilityRole="menuitem"
            accessibilityLabel={action.label}
            accessibilityHint={action.hint}
            onPress={() => {
              onClose();
              action.onPress();
            }}
            testID={action.testID}
            style={({ pressed }) => [
              styles.row,
              action.separate && styles.separate,
              { backgroundColor: theme.surface, borderColor: outline, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <RetroIcon name={action.icon} size={24} color={color} />
            <Text style={[styles.label, { color }]}>{action.label}</Text>
          </Pressable>
        );
      })}
      <Button
        variant="secondary"
        label={strings.common.cancel}
        onPress={onClose}
        testID={testID ? `${testID}-cancel` : undefined}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: SPACE.sm },
  title: { fontSize: TYPE.section, fontWeight: '700', letterSpacing: TRACKING.tight, paddingHorizontal: SPACE.xs, paddingBottom: SPACE.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    minHeight: 48,
    paddingHorizontal: SPACE.lg,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  separate: { marginTop: SPACE.lg },
  label: { flex: 1, fontSize: TYPE.body, fontWeight: '600' },
});
