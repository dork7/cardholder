import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useApp } from '../src/app/AppProvider';
import { displayName } from '../src/cards/display';
import { Card } from '../src/cards/types';
import { scannedText, searchDocumentTitles } from '../src/cards/documentSearch';
import { useDocumentSearch } from '../src/cards/useDocumentSearch';
import { NOTES_ENABLED } from '../src/config';
import { useCardImage } from '../src/hooks/useCardImage';
import { findNotes } from '../src/notes/noteStore';
import { searchSnippet } from '../src/search/librarySearch';
import { strings } from '../src/strings';
import { useInputStyle } from '../src/ui/Field';
import { KeyboardAvoid } from '../src/ui/KeyboardAvoid';
import { LiveText } from '../src/ui/LiveText';
import { CardPicture } from '../src/ui/CardPicture';
import { RetroIcon } from '../src/ui/RetroIcon';
import { Screen } from '../src/ui/Surface';
import { Text } from '../src/ui/Text';
import { TYPE, useTheme } from '../src/ui/theme';
import { useDebouncedQuery } from '../src/ui/useDebouncedQuery';

const s = strings.librarySearch;
type Result = { key: string; href: `/card/${string}` | `/note-view/${string}`; type: string; title: string; snippet: string; card?: Card };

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
        card,
        snippet: searchDocumentTitles([card], settled).length
          ? '' : searchSnippet(scannedText(card), settled),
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
  const status = !query.trim() ? s.prompt : query.trim() !== settled.trim() ? strings.home.searching : NOTES_ENABLED ? s.noResults : s.noDocuments;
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
            <ResultThumb card={item.card} testID={`search-thumb-${item.key}`} />
            <View style={styles.rowText}>
              <Text style={[styles.title, { color: theme.text }]}>{item.title}</Text>
              <Text style={[styles.secondary, { color: theme.muted }]}>{item.type}</Text>
              {!!item.snippet && <Text numberOfLines={3} style={[styles.secondary, { color: theme.text }]}>{item.card ? highlight(item.snippet, settled) : item.snippet}</Text>}
            </View>
          </Pressable>
        )}
      />
      </KeyboardAvoid>
    </Screen>
  );
}

// A document's small preview (a PDF's is its cover page, the first unless changed), or an icon when
// there is none to show: a note, or a document whose picture hasn't loaded or is missing.
function ResultThumb({ card, testID }: { card?: Card; testID: string }) {
  const theme = useTheme();
  const uri = useCardImage(card, 'thumb');
  const icon = !card ? 'note' : card.profile ? 'profile' : card.pdf ? 'pdf' : 'documents';
  return (
    <View style={[styles.thumb, { backgroundColor: theme.bg, borderColor: theme.border }]} testID={testID}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {card && uri ? (
        <>
          <CardPicture uri={uri} vertical={card.vertical} blurPreview={card.blurPreview} radius={3} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.photoDim }]} />
        </>
      ) : <View testID={`${testID}-placeholder`}><RetroIcon name={icon} size={20} color={theme.muted} /></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 16, paddingTop: 8 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  thumb: { width: 48, height: 30, marginTop: 2, borderRadius: 3, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: TYPE.body, fontWeight: '600' },
  secondary: { fontSize: TYPE.secondary },
  status: { paddingVertical: 16, fontSize: TYPE.body },
});

function highlight(snippet: string, query: string) {
  const lower = snippet.toLowerCase();
  const match = [query.trim(), ...query.trim().split(/\s+/)].find((word) => lower.includes(word.toLowerCase()));
  if (!match) return snippet;
  const start = lower.indexOf(match.toLowerCase());
  const end = start + match.length;
  return <>{snippet.slice(0, start)}<Text style={{ fontSize: TYPE.secondary, fontWeight: '700', textDecorationLine: 'underline' }}>
    {snippet.slice(start, end)}
  </Text>{snippet.slice(end)}</>;
}
