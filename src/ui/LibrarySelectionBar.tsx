import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { strings } from '../strings';
import { Button } from './Button';
import { LiveText } from './LiveText';
import { SPACE, useTheme } from './theme';

export function LibrarySelectionBar({ count, allPinned, busy, clear, pin, tag, move, remove, share, testID, deleteID }: {
  count: number;
  allPinned: boolean;
  busy: boolean;
  clear(): void;
  pin(): void;
  tag(): void;
  move(): void;
  remove(): void;
  share?(): void;
  testID: string;
  deleteID?: string;
}) {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  return <View style={[styles.bar, { paddingBottom: bottom + 8, backgroundColor: theme.surface }]} testID={testID}>
    <View style={styles.row}>
      <LiveText style={{ flex: 1, color: theme.text }}>{strings.notes.selectedCount(count)}</LiveText>
      <Button label={strings.common.cancel} variant="secondary" onPress={clear} disabled={busy} />
    </View>
    <View style={styles.row}>
      <Button label={allPinned ? strings.card.unpin : strings.card.pin} variant="secondary" onPress={pin} disabled={busy} />
      <Button label={strings.tags.add} variant="secondary" onPress={tag} disabled={busy} />
      <Button label={strings.selection.moveToSpace} variant="secondary" onPress={move} disabled={busy} />
      {share && <Button label={strings.card.share} variant="secondary" onPress={share} disabled={busy} />}
      <Button label={strings.common.delete} variant="danger" onPress={remove} disabled={busy} testID={deleteID} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  bar: { gap: SPACE.sm, padding: SPACE.lg },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACE.sm },
});
