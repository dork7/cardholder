import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import { cardMarkdown } from '../src/cards/cardMarkdown';
import { displayName } from '../src/cards/display';
import { searchDocumentTitles } from '../src/cards/documentSearch';
import { useDocumentSearch } from '../src/cards/useDocumentSearch';
import { NOTES_ENABLED } from '../src/config';
import { findNotes } from '../src/notes/noteStore';
import { searchSnippet } from '../src/search/librarySearch';
import { strings } from '../src/strings';
import { useInputStyle } from '../src/ui/Field';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { LiveText } from '../src/ui/LiveText';
import { Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { TYPE, useTheme } from '../src/ui/theme';
import { useDebouncedQuery } from '../src/ui/useDebouncedQuery';

const s = strings.librarySearch;
type Result = { key: string; href: `/card/${string}` | `/note-view/${string}`; type: string; title: string; snippet: string };

export default function LibrarySearch() {
  const { cards, folders, notes } = useApp();
  const router = useRouter();
  const theme = useTheme();
  const inputStyle = useInputStyle();
  const [query, setQuery] = useState('');
  const settled = useDebouncedQuery(query);
  const matchingCards = useDocumentSearch(cards, folders, settled);
  const results: Result[] = [];
  if (settled.trim()) {
    for (const card of matchingCards) {
      const title = displayName(card);
      results.push({
        key: `document:${card.id}`,
        href: `/card/${card.id}`,
        type: card.profile ? s.profile : s.document,
        title,
        snippet: searchDocumentTitles([card], settled).length
          ? '' : searchSnippet(cardMarkdown(card, folders).replace(/^#+\s*|^\s*- \*\*|\*\*|^\x60{3,}\w*/gm, ''), settled),
      });
    }
    if (NOTES_ENABLED) {
      for (const note of findNotes(notes, settled)) {
        results.push({
          key: `note:${note.id}`,
          href: `/note-view/${note.id}`,
          type: s.note,
          title: note.title || strings.notes.untitled,
          snippet: note.title.toLowerCase().includes(settled.trim().toLowerCase()) ? '' : searchSnippet(note.body, settled),
        });
      }
    }
  }
  const status = !query.trim() ? s.prompt : query.trim() !== settled.trim() ? strings.home.searching : s.noResults;
  return (
    <Screen style={styles.screen}>
      <KeyboardAvoid>
      <TextInput
        autoFocus
        accessibilityLabel={s.title}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={s.title}
        placeholderTextColor={theme.muted}
        returnKeyType="search"
        style={inputStyle}
        testID="library-search-input"
        value={query}
        onChangeText={setQuery}
      />
      <FlatList
        data={results}
        keyExtractor={(item) => item.key}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<LiveText style={[styles.status, { color: theme.muted }]}>{status}</LiveText>}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(item.href)}
            style={[styles.row, { borderBottomColor: theme.border }]}
          >
            <Text style={[styles.title, { color: theme.text }]}>{item.title}</Text>
            <Text style={[styles.secondary, { color: theme.muted }]}>{item.type}</Text>
            {!!item.snippet && <Text numberOfLines={3} style={[styles.secondary, { color: theme.text }]}>{item.snippet}</Text>}
          </Pressable>
        )}
      />
      </KeyboardAvoid>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 16, paddingTop: 8 },
  row: { minHeight: 48, gap: 4, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: TYPE.body, fontWeight: '600' },
  secondary: { fontSize: TYPE.secondary },
  status: { paddingVertical: 16, fontSize: TYPE.body },
});
