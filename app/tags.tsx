import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import { removeTagEverywhere } from '../src/cards/batch';
import { allTags, cardsWithTag, sameTag } from '../src/cards/tags';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { TagNameInput } from '../src/ui/TagNameInput';
import { Panel, Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { SPACE, TYPE, useTheme } from '../src/ui/theme';
import { dialog } from '../src/ui/dialog';

// Tags attached to items and tags saved for later, with usage counts.
export default function TagsScreen() {
  const { services, cards, notes = [], savedTags = [], refresh } = useApp();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [naming, setNaming] = useState(false);
  const tags = allTags([...cards, ...notes, { tags: savedTags }]);
  const notesWithTag = (tag: string) => notes.filter((note) => note.tags.some((value) => sameTag(value, tag)));

  const remove = async (tag: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const failed = await removeTagEverywhere(services.store, cards, tag);
      let noteFailures = 0;
      for (const note of notesWithTag(tag)) {
        try { await services.notes.setTags(note.id, note.tags.filter((value) => !sameTag(value, tag))); }
        catch { noteFailures++; }
      }
      if (failed + noteFailures === 0) await services.store.tags.remove(tag);
      if (failed + noteFailures > 0) {
        const { title, body } = strings.tagsScreen.removeFailed(failed + noteFailures);
        Alert.alert(title, body);
      }
    } catch {
      Alert.alert(strings.tagsScreen.removeFailed(1).title, strings.tagsScreen.removeFailed(1).body);
    } finally {
      setBusy(false);
      await refresh().catch((e) => console.warn('Refresh after deleting a tag failed', e));
    }
  };

  const add = async (tag: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await services.store.tags.add(tag);
      setNaming(false);
      await refresh();
    } catch {
      Alert.alert(strings.tagsScreen.addFailed);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = (tag: string) =>
    dialog.alert(strings.tagsScreen.deleteConfirmTitle(tag), strings.tagsScreen.deleteConfirmBody(cardsWithTag(tag, cards).length, notesWithTag(tag).length), [
      { text: strings.common.cancel, style: 'cancel' },
      { text: strings.common.delete, style: 'destructive', onPress: () => void remove(tag) },
    ]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.caption, styles.intro, { color: theme.muted }]}>{strings.tagsScreen.intro}</Text>
        {naming ? <Panel style={styles.create}><TagNameInput tags={tags} onSubmit={(tag) => void add(tag)}
          onCancel={() => setNaming(false)} /></Panel>
          : <Button variant="secondary" label={strings.tagsScreen.add} onPress={() => setNaming(true)} testID="manage-add-tag" />}
        {tags.length === 0 && (
          <Text style={[styles.caption, styles.intro, { color: theme.muted }]} testID="no-tags">
            {strings.tagsScreen.empty}
          </Text>
        )}
        {tags.map((tag) => (
          <Panel key={tag} style={styles.row}>
            <View style={styles.text}>
              <Text style={[styles.title, { color: theme.text }]}>{tag}</Text>
              <Text style={[styles.caption, { color: theme.muted }]}>{strings.tagsScreen.count(cardsWithTag(tag, cards).length, notesWithTag(tag).length)}</Text>
            </View>
            <Button
              variant="danger"
              label={strings.common.delete}
              onPress={() => confirmDelete(tag)}
              disabled={busy}
              testID={`delete-tag-${tag}`}
            />
          </Panel>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.xxl },
  create: { padding: SPACE.lg },
  intro: { paddingHorizontal: SPACE.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, padding: SPACE.lg },
  text: { flex: 1, gap: SPACE.xs },
  title: { fontSize: TYPE.body, fontWeight: '700' },
  caption: { fontSize: TYPE.secondary },
});
