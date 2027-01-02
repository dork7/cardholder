import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShowcaseHeader, ShowcaseIcon, ShowcaseSearchButton } from '../src/showcase/ShowcaseActions';
import { useSpaces } from '../src/spaces/useSpaces';
import { MoveSelectionSheet } from '../src/spaces/MoveSelectionSheet';
import { ShowcasePin } from '../src/showcase/ShowcaseLibrary';
import { addSelectionTags, setSelectionPinned } from '../src/app/librarySelection';
import { useLibrarySelection } from '../src/app/useLibrarySelection';
import { useApp } from '../src/app/AppProvider';
import { checklistProgress, NoteBody } from '../src/notes/NoteBody';
import { deleteNotesWithUndo } from '../src/notes/deleteNotesWithUndo';
import { findNotes, Note } from '../src/notes/noteStore';
import { allTags } from '../src/cards/tags';
import { LibrarySelectionBar } from '../src/ui/LibrarySelectionBar';
import { TagSheet } from '../src/ui/TagSheet';
import { TagChips } from '../src/ui/TagChips';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { useInputStyle } from '../src/ui/Field';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { Screen } from '../src/ui/Surface';
import { TabBar } from '../src/ui/TabBar';
import { Text } from '../src/ui/Text';
import { LiveText } from '../src/ui/LiveText';
import { SPACE, TRACKING, TYPE, useTheme } from '../src/ui/theme';
import { useDebouncedQuery } from '../src/ui/useDebouncedQuery';
import { UndoBar } from '../src/ui/UndoBar';

export default function NotesScreen() {
  const { services, refresh, undo, savedTags = [] } = useApp();
  const router = useRouter();
  const theme = useTheme();
  const spaces = useSpaces();
  const inputStyle = useInputStyle();
  const insets = useSafeAreaInsets();
  const [notes, setNotes] = useState<Note[]>([]);
  const [query, setQuery] = useState('');
  const settledQuery = useDebouncedQuery(query);
  const searchPending = query.trim() !== settledQuery.trim();
  const [tag, setTag] = useState<string | null>(null);
  const presentTags = allTags(notes);
  const activeTag = tag && presentTags.some((value) => value.toLocaleLowerCase() === tag.toLocaleLowerCase()) ? tag : null;
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const { keys: selected, active: selecting, clear: clearSelection, toggle: toggleSelection, selectAll } = useLibrarySelection();
  const [tagging, setTagging] = useState(false);
  const [moving, setMoving] = useState(false);
  const inFlight = useRef(false);
  const load = useCallback(async () => {
    setFailed(false);
    try { setNotes(await services.notes.list()); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }, [services]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const toggleTask = async (note: Note, body: string) => {
    setSaving(true);
    setSaveFailed(false);
    try {
      await services.notes.save(note.id, { title: note.title, body });
      setNotes(await services.notes.list());
    } catch { setSaveFailed(true); }
    finally { setSaving(false); }
  };
  const filtered = findNotes(notes, settledQuery, activeTag);
  const picked = { cards: [], notes: filtered.filter((item) => selected.has(item.id)) };
  const allPinned = picked.notes.length > 0 && picked.notes.every((item) => item.pinned);
  const reload = async () => { await load(); await refresh(); };
  const runSelection = async (action: () => Promise<number>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const failures = await action();
      clearSelection();
      await reload();
      if (failures) Alert.alert(strings.selection.failed(failures));
    } catch { setSaveFailed(true); }
    finally { inFlight.current = false; setSaving(false); }
  };
  const pinnedCount = filtered.filter((note) => note.pinned).length;
  const pin = async (note: Note) => {
    setSaving(true);
    setSaveFailed(false);
    try {
      await services.notes.setPinned(note.id, !note.pinned);
      await load();
      await refresh();
    } catch { setSaveFailed(true); }
    finally { setSaving(false); }
  };
  return (
    <Screen style={{ paddingTop: insets.top }}>
      <KeyboardAvoid>
      <ShowcaseHeader title={strings.notes.title}>
        <ShowcaseSearchButton />
        <ShowcaseIcon icon="settings" label={strings.home.settings} onPress={() => router.push('/settings')} />
      </ShowcaseHeader>
      <View style={styles.search}>
        <TextInput value={query} onChangeText={(value) => { clearSelection(); setQuery(value); }} accessibilityLabel={strings.notes.search}
          placeholder={strings.notes.search} placeholderTextColor={theme.muted}
          autoCorrect={false} autoCapitalize="none" style={inputStyle} testID="notes-search" />
      </View>
      {presentTags.length > 0 && <TagChips tags={presentTags} selected={activeTag ? [activeTag] : []} includeAll onPress={(value) => { clearSelection(); setTag(value); }} />}
      {saveFailed && <LiveText style={{ color: theme.danger, padding: SPACE.lg }}>{strings.notes.failed}</LiveText>}
      {loading ? <ActivityIndicator color={theme.accent} /> : failed ? (
        <View style={styles.search}>
          <LiveText style={{ color: theme.danger }}>{strings.notes.loadFailed}</LiveText>
          <Button label={strings.notes.retry} variant="secondary" onPress={() => void load()} />
        </View>
      ) : (
        <FlatList data={filtered} keyExtractor={(note) => note.id} keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListEmptyComponent={<View>
            <LiveText style={[styles.empty, { color: theme.muted }]}>{query.trim() ? (searchPending ? strings.notes.searching : strings.notes.noResults) : strings.notes.empty}</LiveText>
            {!!query.trim() && <Button label={strings.notes.clearSearch} variant="secondary" onPress={() => setQuery('')} />}
          </View>}
          renderItem={({ item, index }) => {
            const progress = checklistProgress(item.body);
            return (
              <View>
                {(index === 0 || index === pinnedCount) && (
                  <>
                    <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>
                      {item.pinned ? 'Pinned notes' : 'All notes'}
                    </Text>
                    {selecting && <Button variant="secondary" disabled={saving || searchPending} label={strings.selection.selectAll}
                      accessibilityLabel={strings.selection.selectSection(item.pinned ? 'Pinned notes' : 'All notes')}
                      onPress={() => selectAll(filtered.filter((note) => note.pinned === item.pinned).map(({ id }) => id))} />}
                  </>
                )}
                <View style={[styles.row, { borderColor: theme.border }]}>
                  <View style={styles.noteHeading}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={item.title.trim() || strings.notes.untitled}
                      accessibilityState={selecting ? { selected: selected.has(item.id) } : undefined}
                      disabled={saving && selecting}
                      onPress={() => selecting ? toggleSelection(item.id) : router.push(item.draft ? `/note/${item.id}` : `/note-view/${item.id}`)}
                      onLongPress={() => toggleSelection(item.id)}
                      testID={`note-${item.id}`}
                      style={({ pressed }) => [styles.noteLink, { backgroundColor: selected.has(item.id) ? theme.bannerBg : pressed ? theme.glass : undefined }]}
                    >
                      <Text numberOfLines={2} style={[styles.title, { color: theme.text }]}>{item.title.trim() || strings.notes.untitled}</Text>
                      {item.draft && <Text style={[styles.caption, { color: theme.muted }]}>{strings.notes.draft}</Text>}
                      <Text style={[styles.caption, { color: theme.muted }]}>{spaces.find(item.spaceId).name} space</Text>
                      {!!item.tags.length && <Text style={[styles.caption, { color: theme.muted }]}>{item.tags.join(' · ')}</Text>}
                    </Pressable>
                    {!selecting && <ShowcasePin pinned={item.pinned} disabled={saving} onPress={() => void pin(item)} />}
                  </View>
                  {progress.total > 0 && <Text style={[styles.caption, { color: theme.muted }]}
                    accessibilityLabel={strings.notes.checklistProgress(progress.checked, progress.total)}>
                    {strings.notes.checklistProgress(progress.checked, progress.total)}
                  </Text>}
                  {!selecting && !!item.body && <NoteBody body={item.body} disabled={saving} onChange={(body) => void toggleTask(item, body)} />}
                </View>
              </View>
            );
          }} />
      )}
      </KeyboardAvoid>
      {selecting ? <LibrarySelectionBar count={picked.notes.length} allPinned={allPinned} busy={saving}
        clear={clearSelection} pin={() => void runSelection(() => setSelectionPinned(services, picked, !allPinned))}
        tag={() => setTagging(true)}
        move={() => setMoving(true)}
        remove={() => void runSelection(() => deleteNotesWithUndo(services.notes, undo, picked.notes.map(({ id }) => id), reload))}
        testID="note-selection" deleteID="delete-selected-notes" /> : <>
        <UndoBar undo={undo} atTop />
        <TabBar active="notes" action={{ label: strings.notes.add, onPress: () => router.push('/note/new'), testID: 'add-note' }} />
      </>}
      {tagging && <TagSheet visible title={strings.tags.add} existing={allTags([...notes, { tags: savedTags }])} onClose={() => setTagging(false)}
        onApply={(tags) => { setTagging(false); void runSelection(() => addSelectionTags(services, picked, tags)); }} />}
      {moving && <MoveSelectionSheet items={picked} services={services} undo={undo} refresh={reload}
        clear={clearSelection} close={() => setMoving(false)} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.md, gap: SPACE.md },
  heading: { fontSize: TYPE.section, fontWeight: '700', paddingTop: SPACE.md, paddingBottom: 6 },
  noteLink: { flex: 1, minHeight: 48, justifyContent: 'center' },
  noteHeading: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  list: { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.lg, flexGrow: 1 },
  row: { paddingVertical: SPACE.lg, minHeight: 64, borderBottomWidth: StyleSheet.hairlineWidth, gap: SPACE.sm },
  title: { fontSize: TYPE.section, fontWeight: '700', letterSpacing: TRACKING.tight },
  body: { fontSize: TYPE.body },
  caption: { fontSize: TYPE.caption },
  empty: { fontSize: TYPE.body, textAlign: 'center', paddingVertical: SPACE.xxl },
});
