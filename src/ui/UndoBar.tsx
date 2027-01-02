import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { Undo } from '../app/undo';
import { strings } from '../strings';
import { Button } from './Button';
import { showError } from './errorAlert';
import { LiveText } from './LiveText';
import { GlassSurface } from './Surface';
import { RADIUS, SPACE, TYPE, useTheme } from './theme';

// "Deleted Passport · Undo" while a removal can still be taken back (see app/undo.ts), floating in the
// same glass as the home dock. The message is a live region, so screen readers hear it, and Undo is a
// labelled button they can reach.
export function UndoBar({ undo, atTop = false }: { undo: Undo; atTop?: boolean }) {
  const theme = useTheme();
  const removal = useSyncExternalStore(undo.subscribe, undo.current);
  if (!removal) return null;

  const press = () =>
    undo.undo().catch((e) => {
      console.warn('Undo failed', e);
      showError(removal.failure ?? 'undo', e);
    });

  return (
    <GlassSurface testID="undo-bar" style={[styles.bar, atTop && styles.top]} strong>
      <LiveText style={[styles.message, { color: theme.text }]} numberOfLines={atTop ? undefined : 2}>
        {removal.message}
      </LiveText>
      {removal.action !== null && <View style={styles.action}>
        <Button
          variant="secondary"
          label={removal.action?.label ?? strings.undo.undo}
          accessibilityHint={removal.action ? removal.action.hint : strings.undo.undoHint}
          onPress={() => void press()}
          testID="undo-button"
        />
      </View>}
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  // Screen already applies the status bar inset outside its content wrapper.
  top: { position: 'absolute', top: 0, start: 0, end: 0, zIndex: 1, borderRadius: RADIUS.none },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingVertical: SPACE.sm,
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.sm,
    marginBottom: SPACE.sm,
  },
  message: { flex: 1, fontSize: TYPE.secondary, fontWeight: '600' },
  action: { minWidth: 96 },
});
