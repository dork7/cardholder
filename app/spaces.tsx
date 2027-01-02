import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addSelectionTags, deleteLibrarySelection, setSelectionPinned } from '../src/app/librarySelection';
import { useLibrarySelection } from '../src/app/useLibrarySelection';
import { useApp } from '../src/app/AppProvider';
import { allTags, isId } from '../src/cards/tags';
import { useDocumentSearch } from '../src/cards/useDocumentSearch';
import { NOTES_ENABLED } from '../src/config';
import { findNotes } from '../src/notes/noteStore';
import { ShowcaseHeader, ShowcaseIcon, ShowcaseSearchButton } from '../src/showcase/ShowcaseActions';
import { EmptySection, ShowcaseDocumentRow, ShowcaseNoteRow, ShowcaseSectionHeading, SpaceCarousel } from '../src/showcase/ShowcaseLibrary';
import { SpaceForm } from '../src/spaces/SpaceForm';
import { CustomSpace, SpaceId } from '../src/spaces/spaces';
import { useSpaces } from '../src/spaces/useSpaces';
import { MoveSelectionSheet } from '../src/spaces/MoveSelectionSheet';
import { shareCards } from '../src/share/shareCard';
import { useConfirmIdShare } from '../src/share/useConfirmIdShare';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { BottomSheet } from '../src/ui/BottomSheet';
import { ConfirmSheet } from '../src/ui/ConfirmSheet';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { LibrarySelectionBar } from '../src/ui/LibrarySelectionBar';
import { LiveText } from '../src/ui/LiveText';
import { Text } from '../src/ui/Text';
import { TagSheet } from '../src/ui/TagSheet';
import { UndoBar } from '../src/ui/UndoBar';
import { showError } from '../src/ui/errorAlert';
import { useInputStyle } from '../src/ui/Field';
import { Screen } from '../src/ui/Surface';
import { TabBar } from '../src/ui/TabBar';
import { RADIUS, SPACE, useTheme } from '../src/ui/theme';
import { useDebouncedQuery } from '../src/ui/useDebouncedQuery';

export default function SpacesScreen() {
  const { cards, folders, notes: allNotes, savedTags = [], services, refresh, undo } = useApp();
  const notes = NOTES_ENABLED ? allNotes : [];
  const { space } = useLocalSearchParams<{ space?: string }>();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const inputStyle = useInputStyle();
  const confirmIdShare = useConfirmIdShare();
  const { find } = useSpaces();
  const selected = find(space);
  const custom = 'color' in selected ? selected : null;
  const [form, setForm] = useState<'new' | CustomSpace | null>(null);
  const [confirm, setConfirm] = useState<'choice' | 'delete' | null>(null);
  const [error, setError] = useState<string>();
  const removing = useRef(false);
  const [query, setQuery] = useState('');
  const settled = useDebouncedQuery(query);
  const documents = useDocumentSearch(cards, folders, settled).filter((card) => find(card.spaceId).id === selected.id);
  const spaceNotes = findNotes(notes, settled).filter((note) => find(note.spaceId).id === selected.id);
  const selection = useLibrarySelection(selected.id);
  const [busy, setBusy] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [moving, setMoving] = useState(false);
  const writing = useRef(false);
  const select = (id: SpaceId) => {
    selection.clear();
    setQuery('');
    setError(undefined);
    router.setParams({ space: id });
  };
  const removeSpace = async (documents: 'keep' | 'delete') => {
    if (!custom || removing.current) return;
    removing.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await services.store.spaces.remove(custom.id, documents);
      select('personal');
      await refresh();
    } catch {
      setError(strings.spaces.deleteFailed);
    } finally {
      setBusy(false);
      setConfirm(null);
      removing.current = false;
    }
  };
  const picked = {
    cards: documents.filter(({ id }) => selection.keys.has(`document:${id}`)),
    notes: spaceNotes.filter(({ id }) => selection.keys.has(`note:${id}`)),
  };
  const count = picked.cards.length + picked.notes.length;
  const documentsInSpace = cards.filter((card) => find(card.spaceId).id === selected.id).length;
  const allPinned = count > 0 && [...picked.cards, ...picked.notes].every((item) => item.pinned);
  const rowSelection = (key: string) => ({
    active: selection.active, selected: selection.keys.has(key), disabled: busy && selection.active,
    toggle: () => selection.toggle(key),
  });
  const run = async (action: () => Promise<number>) => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      const failures = await action();
      selection.clear();
      await refresh();
      if (failures) Alert.alert(strings.selection.failed(failures));
    } catch {
      Alert.alert(strings.selection.failed(count));
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  const share = () => {
    const profiles = picked.cards.some((card) => !!card.profile);
    confirmIdShare({
      hasId: profiles || picked.cards.some(isId),
      title: profiles ? strings.profiles.shareTitle : strings.home.shareIdsTitle,
      body: profiles ? strings.profiles.shareBody : strings.home.shareIdsBody,
      go: () => shareCards(services.store, picked.cards).catch((error) => showError('shareMany', error)),
    });
  };
  return <Screen style={{ paddingTop: insets.top }}>
    <ShowcaseHeader title={strings.spaces.title}>
      <ShowcaseSearchButton />
      <ShowcaseIcon icon="settings" label={strings.home.settings} onPress={() => router.push('/settings')} />
    </ShowcaseHeader>
    <KeyboardAvoid><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <SpaceCarousel cards={cards} notes={notes} selected={selected.id}
        onSelect={select} onNew={() => setForm('new')} />
      <ShowcaseSectionHeading title={selected.name} />
      {custom && <Button variant="secondary" label={strings.spaces.editSpace} onPress={() => setForm(custom)} />}
      <TextInput accessibilityLabel={strings.spaces.search} placeholder={strings.spaces.search} placeholderTextColor={theme.muted}
        value={query} onChangeText={(value) => { selection.clear(); setQuery(value); }} style={inputStyle} testID="space-search" />
      <View style={[styles.group, { backgroundColor: theme.glassStrong }]}>
        <ShowcaseSectionHeading title={strings.spaces.documents} />
        {selection.active && documents.length > 0 && <Button variant="secondary" disabled={busy || query.trim() !== settled.trim()}
          label={strings.selection.selectAll} accessibilityLabel={strings.selection.selectSection(strings.spaces.documents)}
          onPress={() => selection.selectAll(documents.map(({ id }) => `document:${id}`))} />}
        {documents.length ? documents.map((card) => <ShowcaseDocumentRow key={card.id} card={card} inSpace selection={rowSelection(`document:${card.id}`)} />) :
          <EmptySection>{query ? strings.spaces.noMatchingDocuments : strings.spaces.noDocuments}</EmptySection>}
      </View>
      {NOTES_ENABLED && <View style={[styles.group, { backgroundColor: theme.glassStrong }]}>
        <ShowcaseSectionHeading title={strings.spaces.notes} />
        {selection.active && spaceNotes.length > 0 && <Button variant="secondary" disabled={busy || query.trim() !== settled.trim()}
          label={strings.selection.selectAll} accessibilityLabel={strings.selection.selectSection(strings.spaces.notes)}
          onPress={() => selection.selectAll(spaceNotes.map(({ id }) => `note:${id}`))} />}
        {spaceNotes.length ? spaceNotes.map((note) => <ShowcaseNoteRow key={note.id} note={note} inSpace selection={rowSelection(`note:${note.id}`)} />) :
          <EmptySection>{query ? strings.spaces.noMatchingNotes : strings.spaces.noNotes}</EmptySection>}
      </View>}
      {error && <LiveText style={{ color: theme.danger }}>{error}</LiveText>}
      {custom && <Button variant="danger" label={strings.spaces.deleteSpace} onPress={() => setConfirm('choice')} />}
    </ScrollView></KeyboardAvoid>
    {form && <SpaceForm space={form === 'new' ? undefined : form} onClose={() => setForm(null)} onSaved={(saved) => {
      setForm(null);
      select(saved.id);
    }} />}
    {custom && <BottomSheet visible={confirm === 'choice'} title={strings.spaces.confirmDelete(custom.name)}
      onClose={() => { if (!removing.current) setConfirm(null); }} testID="space-delete-choice">
      <Text style={{ color: theme.text }}>{strings.spaces.deleteChoice}</Text>
      <Button variant="secondary" label={strings.common.cancel} onPress={() => setConfirm(null)} testID="space-delete-cancel" />
      <Button variant="secondary" label={strings.spaces.keepDocuments} disabled={busy}
        onPress={() => void removeSpace('keep')} testID="space-delete-keep" />
      {documentsInSpace > 0 && <Button variant="danger" label={strings.spaces.deleteDocumentsToo} disabled={busy}
        onPress={() => setConfirm('delete')} testID="space-delete-with-documents" />}
    </BottomSheet>}
    {custom && <ConfirmSheet visible={confirm === 'delete'} title={strings.spaces.confirmDeleteDocuments(documentsInSpace)}
      body={strings.spaces.confirmDeleteDocumentsBody} confirmLabel={strings.spaces.deleteDocumentsToo}
      onConfirm={() => void removeSpace('delete')} onCancel={() => { if (!removing.current) setConfirm('choice'); }} busy={busy} />}
    {selection.active ? <LibrarySelectionBar count={count} allPinned={allPinned} busy={busy} clear={selection.clear}
      pin={() => void run(() => setSelectionPinned(services, picked, !allPinned))} tag={() => setTagging(true)}
      move={() => setMoving(true)}
      share={picked.cards.length && !picked.notes.length ? share : undefined}
      remove={() => void run(() => deleteLibrarySelection(services, undo, picked, refresh))}
      testID="space-selection" deleteID="delete-space-selection" /> : <>
      <UndoBar undo={undo} atTop />
      <TabBar active="spaces" action={{ label: strings.home.addCard, onPress: () => router.push(`/edit/new?space=${selected.id}`), testID: 'showcase-add-button' }} />
    </>}
    {tagging && <TagSheet visible title={strings.tags.add} existing={allTags([...cards, ...notes, { tags: savedTags }])}
      onClose={() => setTagging(false)} onApply={(tags) => {
        setTagging(false);
        void run(() => addSelectionTags(services, picked, tags));
      }} />}
    {moving && <MoveSelectionSheet items={picked} services={services} undo={undo} refresh={refresh}
      clear={selection.clear} close={() => setMoving(false)} initialSpace={selected.id} />}
  </Screen>;
}

const styles = StyleSheet.create({
  content: { padding: SPACE.lg, gap: SPACE.lg, paddingBottom: SPACE.xl },
  group: { padding: SPACE.lg, borderRadius: RADIUS.lg, gap: SPACE.xs },
});
