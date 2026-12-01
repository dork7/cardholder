import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../src/app/AppProvider';
import { useDocumentSearch } from '../src/cards/useDocumentSearch';
import { NOTES_ENABLED } from '../src/config';
import { findNotes } from '../src/notes/noteStore';
import { ShowcaseAdd, ShowcaseHeader, ShowcaseIcon } from '../src/showcase/ShowcaseActions';
import { EmptySection, ShowcaseDocumentRow, ShowcaseNoteRow, ShowcaseSectionHeading, SpaceCarousel } from '../src/showcase/ShowcaseLibrary';
import { SpaceForm } from '../src/spaces/SpaceForm';
import { CustomSpace, SpaceId } from '../src/spaces/spaces';
import { useSpaces } from '../src/spaces/useSpaces';
import { strings } from '../src/strings';
import { Button } from '../src/ui/Button';
import { ConfirmSheet } from '../src/ui/ConfirmSheet';
import { LiveText } from '../src/ui/LiveText';
import { useInputStyle } from '../src/ui/Field';
import { Screen } from '../src/ui/Surface';
import { TabBar } from '../src/ui/TabBar';
import { RADIUS, useTheme } from '../src/ui/theme';
import { useDebouncedQuery } from '../src/ui/useDebouncedQuery';

export default function SpacesScreen() {
  const { cards, folders, notes: allNotes, services, refresh } = useApp();
  const notes = NOTES_ENABLED ? allNotes : [];
  const { space } = useLocalSearchParams<{ space?: string }>();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const inputStyle = useInputStyle();
  const { find } = useSpaces();
  const selected = find(space);
  const custom = 'color' in selected ? selected : null;
  const [form, setForm] = useState<'new' | CustomSpace | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const removing = useRef(false);
  const [query, setQuery] = useState('');
  const settled = useDebouncedQuery(query);
  const documents = useDocumentSearch(cards, folders, settled).filter((card) => find(card.spaceId).id === selected.id);
  const spaceNotes = findNotes(notes, settled).filter((note) => find(note.spaceId).id === selected.id);
  const select = (id: SpaceId) => {
    setQuery('');
    setError(undefined);
    router.setParams({ space: id });
  };
  const removeSpace = async () => {
    if (!custom || removing.current) return;
    removing.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await services.store.spaces.remove(custom.id);
      select('personal');
      await refresh();
    } catch {
      setError(strings.spaces.deleteFailed);
    } finally {
      setBusy(false);
      setConfirm(false);
      removing.current = false;
    }
  };
  return <Screen style={{ paddingTop: insets.top }}>
    <ShowcaseHeader title={strings.spaces.title}>
      <ShowcaseIcon icon="settings" label="Settings" onPress={() => router.push('/settings')} />
    </ShowcaseHeader>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <SpaceCarousel cards={cards} notes={notes} selected={selected.id}
        onSelect={select} onNew={() => setForm('new')} />
      <ShowcaseSectionHeading title={selected.name} />
      {custom && <Button variant="secondary" label={strings.spaces.editSpace} onPress={() => setForm(custom)} />}
      <TextInput accessibilityLabel="Search this space" placeholder="Search this space" placeholderTextColor={theme.muted}
        value={query} onChangeText={setQuery} style={inputStyle} testID="space-search" />
      <View style={[styles.group, { backgroundColor: theme.glassStrong }]}>
        <ShowcaseSectionHeading title="Documents" />
        {documents.length ? documents.map((card) => <ShowcaseDocumentRow key={card.id} card={card} />) :
          <EmptySection>{query ? 'No matching documents.' : 'No documents in this space yet.'}</EmptySection>}
      </View>
      {NOTES_ENABLED && <View style={[styles.group, { backgroundColor: theme.glassStrong }]}>
        <ShowcaseSectionHeading title="Notes" />
        {spaceNotes.length ? spaceNotes.map((note) => <ShowcaseNoteRow key={note.id} note={note} />) :
          <EmptySection>{query ? 'No matching notes.' : 'No notes in this space yet.'}</EmptySection>}
      </View>}
      {error && <LiveText style={{ color: theme.danger }}>{error}</LiveText>}
      {custom && <Button variant="danger" label={strings.spaces.deleteSpace} onPress={() => setConfirm(true)} />}
    </ScrollView>
    {form && <SpaceForm space={form === 'new' ? undefined : form} onClose={() => setForm(null)} onSaved={(saved) => {
      setForm(null);
      select(saved.id);
    }} />}
    {custom && <ConfirmSheet visible={confirm} title={strings.spaces.confirmDelete(custom.name)} body={strings.spaces.confirmMove}
      confirmLabel={strings.spaces.deleteSpace} onConfirm={removeSpace} onCancel={() => { if (!removing.current) setConfirm(false); }} busy={busy} />}
    <ShowcaseAdd spaceId={selected.id} />
    <TabBar active="spaces" />
  </Screen>;
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 88 },
  group: { padding: 16, borderRadius: RADIUS.lg, gap: 4 },
});
