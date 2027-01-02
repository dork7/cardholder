import { StyleSheet, View } from 'react-native';
import { strings } from '../strings';
import { Button } from './Button';
import { RetroIcon } from './RetroIcon';
import { Text } from './Text';
import { RADIUS, SPACE, TRACKING, TYPE, useTheme } from './theme';

// The first-run hero: the encryption promise and the one thing to do next. With `onAdd` it carries
// the add action itself (Home); without, it points to the + button (Documents).
export function EmptyLibrary({ onAdd }: { onAdd?: () => void }) {
  const theme = useTheme();
  return <View style={styles.empty} testID="empty-state">
    <View style={[styles.icon, { backgroundColor: theme.glassStrong, borderColor: theme.border }]}>
      <RetroIcon name="folder" size={64} color={theme.accent} />
    </View>
    <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">{strings.home.emptyTitle}</Text>
    <Text style={[styles.promise, { color: theme.muted }]}>{strings.promise}</Text>
    {onAdd
      ? <View style={styles.action}><Button label={strings.home.addCard} onPress={onAdd} testID="empty-add" /></View>
      : <Text style={[styles.promise, { color: theme.text }]}>{strings.home.emptyHint}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: SPACE.md },
  icon: { width: 124, height: 124, borderRadius: RADIUS.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: TYPE.title, fontWeight: '700', letterSpacing: TRACKING.tight, textAlign: 'center' },
  promise: { fontSize: TYPE.body, textAlign: 'center' },
  action: { alignSelf: 'stretch' },
});
