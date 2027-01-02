import { AppearanceToggle } from '../src/ui/AppearanceToggle';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../src/app/AppProvider';
import { sortCards } from '../src/cards/listing';
import { recentTagsInUse } from '../src/cards/recentTags';
import { listDocumentVisits, DocumentVisit, visitLabel } from '../src/showcase/documentVisits';
import { ShowcaseIcon, ShowcaseSearchButton } from '../src/showcase/ShowcaseActions';
import { EmptySection, ShowcaseDocumentRow, ShowcaseNoteRow, ShowcaseSectionHeading, SpaceCarousel } from '../src/showcase/ShowcaseLibrary';
import { QuickAccess } from '../src/showcase/QuickAccess';
import { NOTES_ENABLED } from '../src/config';
import { strings } from '../src/strings';
import { formatActivityAgo } from '../src/time/dates';
import { Button } from '../src/ui/Button';
import { ChipRow } from '../src/ui/ChipRow';
import { Screen } from '../src/ui/Surface';
import { TabBar } from '../src/ui/TabBar';
import { Text } from '../src/ui/Text';
import { RADIUS, SPACE, TYPE, useTheme } from '../src/ui/theme';
import { UndoBar } from '../src/ui/UndoBar';
import { EmptyLibrary } from '../src/ui/EmptyLibrary';

const PAGE_INSET = 16;
const HOME_MAX_WIDTH = 600;

export default function Home() {
  const { cards, notes: allNotes, services, undo, openImportOnReady, clearOpenImport, pdfBackfill, stopPdfBackfill } = useApp();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [visits, setVisits] = useState<DocumentVisit[]>([]);
  useFocusEffect(useCallback(() => {
    let active = true;
    void listDocumentVisits(services.db).then((next) => { if (active) setVisits(next); }).catch(() => {});
    return () => { active = false; };
  }, [services]));
  const [usedTags, setUsedTags] = useState<string[]>([]);
  // Read again when the documents change too, as Undo can put a tag back while Home is showing.
  useFocusEffect(useCallback(() => {
    let active = true;
    void services.store.tags.recent().then((next) => { if (active) setUsedTags(next); }).catch(() => {});
    return () => { active = false; };
  }, [services, cards]));
  useEffect(() => {
    if (!openImportOnReady) return;
    clearOpenImport();
    router.push('/import');
  }, [openImportOnReady, clearOpenImport, router]);

  const byId = new Map(cards.map((card) => [card.id, card]));
  const recent = visits.flatMap((visit) => {
    const card = byId.get(visit.id);
    return card ? [{ card, visitedAt: visit.visitedAt }] : [];
  }).slice(0, 3);
  const recentTags = recentTagsInUse(usedTags, cards);
  const openTag = (tag: string) => {
    void services.store.tags.markUsed(tag).catch((e) => console.warn('Recording the tag as recent failed', e));
    router.replace({ pathname: '/documents', params: { tag } });
  };
  const now = Date.now();
  const notes = NOTES_ENABLED ? allNotes : [];
  const recentNotes = [...notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 2);
  // A new library has one clear first step; the pinned, recent and notes panels would only be empty.
  const empty = cards.length === 0 && notes.length === 0;
  const add = () => router.push('/edit/new');
  return <Screen style={{ paddingTop: insets.top }}>
    <View style={styles.header}>
      <View style={styles.brandMark} aria-hidden>
        {[[12, 0], [0, 12], [12, 12], [24, 12], [12, 24]].map(([left, top]) => (
          <View key={`${left}-${top}`} style={[styles.brandDot, { left, top, backgroundColor: theme.accent }]} />
        ))}
      </View>
      <View style={styles.brand}>
        <Text style={[styles.brandName, { color: theme.text }]}>doc keeper</Text>
        <Text style={{ color: theme.muted, fontSize: TYPE.caption }}>{strings.home.tagline}</Text>
      </View>
      <AppearanceToggle />
      <ShowcaseSearchButton />
      <ShowcaseIcon icon="settings" label={strings.home.settings} onPress={() => router.push('/settings')} />
    </View>
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: SPACE.xl }]} testID="showcase-home">
      {pdfBackfill && <View style={styles.panel}>
        <Text style={{ color: theme.text }}>{strings.home.backfillProgress(pdfBackfill.done, pdfBackfill.total)}</Text>
        <Button variant="secondary" label={strings.common.cancel} onPress={stopPdfBackfill} testID="backfill-cancel" />
      </View>}
      {empty && <View style={styles.hero}><EmptyLibrary onAdd={add} /></View>}
      {!empty && <QuickAccess cards={sortCards(cards).filter((card) => card.pinned)} />}
      {!empty && <View style={[styles.panel, { backgroundColor: theme.glassStrong, borderColor: theme.border }]}>
        <ShowcaseSectionHeading title={strings.home.recentTitle} onPress={() => router.replace('/documents?mode=recent')} />
        {recent.length ? recent.map(({ card, visitedAt }) => (
          <ShowcaseDocumentRow key={card.id} card={card} subtitle={visitLabel(card, visitedAt, now)} />
        )) : <EmptySection>{strings.home.recentEmpty}</EmptySection>}
      </View>}
      {NOTES_ENABLED && !empty && <View style={[styles.panel, { backgroundColor: theme.glassStrong, borderColor: theme.border }]}>
        <ShowcaseSectionHeading title={strings.home.notesTitle} onPress={() => router.replace('/notes')} />
        {recentNotes.length ? recentNotes.map((note) => <ShowcaseNoteRow key={note.id} note={note} subtitle={strings.home.noteChanged(formatActivityAgo(note.updatedAt, now))} />)
          : <EmptySection>{strings.home.notesEmpty}</EmptySection>}
      </View>}
      <View style={[styles.panel, { backgroundColor: theme.glassStrong, borderColor: theme.border }]}>
        <ShowcaseSectionHeading title={strings.home.spacesTitle} onPress={() => router.replace('/spaces')} />
        <SpaceCarousel cards={cards} notes={notes} onSelect={(id) => router.replace(`/spaces?space=${id}`)} />
      </View>
      {recentTags.length > 0 && <View testID="recent-tags" style={[styles.panel, { backgroundColor: theme.glassStrong, borderColor: theme.border }]}>
        <ShowcaseSectionHeading title={strings.home.recentTags} />
        <ChipRow chips={recentTags.map((tag) => ({ key: tag, label: tag, onPress: () => openTag(tag), testID: `recent-tag-${tag}` }))} />
      </View>}
    </ScrollView>
    <UndoBar undo={undo} atTop />
    <TabBar active="home" action={{ label: strings.home.addCard, onPress: add, testID: 'showcase-add-button' }} />
  </Screen>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingHorizontal: SPACE.lg, paddingVertical: 14, gap: SPACE.sm },
  brandMark: { width: 34, height: 34, marginEnd: 3 },
  brandDot: { position: 'absolute', width: 10, height: 10, borderRadius: RADIUS.pill },
  brand: { flex: 1, minWidth: 106 },
  brandName: { fontWeight: '700', fontSize: TYPE.section, letterSpacing: -0.4 },
  content: { padding: PAGE_INSET, paddingTop: 0, gap: SPACE.lg, width: '100%', maxWidth: HOME_MAX_WIDTH, alignSelf: 'center' },
  hero: { paddingVertical: SPACE.xl },
  panel: { borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACE.lg, gap: SPACE.xs },
});
