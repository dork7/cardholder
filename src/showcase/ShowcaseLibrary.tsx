import { useRouter } from 'expo-router';
import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useApp } from '../app/AppProvider';
import { displayName } from '../cards/display';
import { Card } from '../cards/types';
import { useCardImage } from '../hooks/useCardImage';
import { Note } from '../notes/noteStore';
import { SpaceId } from '../spaces/spaces';
import { spaceTint, useSpaces } from '../spaces/useSpaces';
import { strings } from '../strings';
import { CardPicture } from '../ui/CardPicture';
import { ListRow, RowSupport } from '../ui/ListRow';
import { SelectionMark } from '../ui/SelectionMark';
import { RetroIcon } from '../ui/RetroIcon';
import { Text } from '../ui/Text';
import { RADIUS, SPACE, TYPE, useTheme } from '../ui/theme';
import { showError } from '../ui/errorAlert';
import { ShowcaseIcon } from './ShowcaseActions';

export function DocumentArtwork({ card }: { card: Card }) {
  const uri = useCardImage(card, 'thumb');
  const theme = useTheme();
  const { find } = useSpaces();
  return <View style={[styles.artwork, { backgroundColor: spaceTint(find(card.spaceId), theme) }]}>
    <CardPicture uri={uri} vertical={card.pdf ? false : card.vertical} resizeMode={card.pdf ? 'contain' : 'cover'} blurPreview={card.blurPreview} />
    {!uri && <RetroIcon name="documents" color={theme.accent} />}
  </View>;
}

type RowSelection = { active: boolean; selected: boolean; disabled?: boolean; toggle(): void };

// Inside a Space, `inSpace` drops the row's "Personal space" line, which would only repeat the heading.
export function ShowcaseDocumentRow({ card, subtitle, selection, inSpace = false }: { card: Card; subtitle?: string; selection?: RowSelection; inSpace?: boolean }) {
  const { services, refresh } = useApp();
  const router = useRouter();
  const pin = () => void services.store.setPinned(card.id, !card.pinned).then(refresh).catch(() => showError(card.pinned ? 'unpin' : 'pin', null));
  return <SpaceRow name={displayName(card)} subtitle={subtitle} selection={selection} spaceId={card.spaceId} inSpace={inSpace}
    open={() => router.push(`/card/${card.id}`)} testID={selection && `space-document-${card.id}`}
    markID={`select-mark-document:${card.id}`} pin={<ShowcasePin pinned={card.pinned} onPress={pin} />}
    art={<View style={styles.thumb}><DocumentArtwork card={card} /></View>} />;
}

export function ShowcaseNoteRow({ note, subtitle, selection, inSpace = false }: { note: Note; subtitle?: string; selection?: RowSelection; inSpace?: boolean }) {
  const { services, refresh } = useApp();
  const theme = useTheme();
  const router = useRouter();
  const { find } = useSpaces();
  const pin = () => void services.notes.setPinned(note.id, !note.pinned).then(refresh).catch(() => showError(note.pinned ? 'unpin' : 'pin', null));
  return <SpaceRow name={note.title.trim() || strings.notes.untitled} subtitle={subtitle} selection={selection} spaceId={note.spaceId}
    inSpace={inSpace} open={() => router.push(`/note-view/${note.id}`)} testID={selection && `space-note-${note.id}`}
    markID={`select-mark-note:${note.id}`} pin={<ShowcasePin pinned={note.pinned} onPress={pin} />}
    art={<View style={[styles.thumb, styles.noteIcon, { backgroundColor: spaceTint(find(note.spaceId), theme) }]}>
      <RetroIcon name="note" color={theme.accent} />
    </View>} />;
}

// A document or note in a Space or on Home, on the shared ListRow: artwork, name, its Space and a
// subtitle, and a Pin control (hidden while selecting).
function SpaceRow({ name, subtitle, selection, spaceId, inSpace, open, testID, markID, pin, art }: {
  name: string; subtitle?: string; selection?: RowSelection; spaceId?: SpaceId; inSpace: boolean; open(): void;
  testID?: string; markID: string; pin: ReactNode; art: ReactNode;
}) {
  const theme = useTheme();
  const { find } = useSpaces();
  return <ListRow title={name} accessibilityHint={subtitle}
    accessibilityState={selection?.active ? { selected: selection.selected } : undefined} disabled={selection?.disabled}
    selected={selection?.selected} onLongPress={selection?.toggle} onPress={() => selection?.active ? selection.toggle() : open()}
    testID={testID} style={[styles.row, { borderColor: theme.border }]}
    leading={<>{selection?.active && <SelectionMark selected={selection.selected} testID={markID} />}{art}</>}
    supporting={<>
      {!inSpace && <RowSupport>{strings.spaces.rowSpace(find(spaceId).name)}</RowSupport>}
      {!!subtitle && <Text style={{ color: theme.muted, fontSize: TYPE.caption }}>{subtitle}</Text>}
    </>}
    trailing={!selection?.active && pin} />;
}

export function ShowcasePin({ pinned, onPress, disabled = false }: { pinned: boolean; onPress(): void; disabled?: boolean }) {
  const theme = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={pinned ? strings.card.unpin : strings.card.pin}
    accessibilityState={{ selected: pinned, disabled }} disabled={disabled} onPress={onPress} style={styles.pin}>
    <RetroIcon name="pin" size={20} color={pinned ? theme.accent : theme.muted} />
  </Pressable>;
}

export function ShowcaseSectionHeading({ title, onPress }: { title: string; onPress?: () => void }) {
  const theme = useTheme();
  return <View style={styles.sectionHeading}>
    <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
    {onPress && <ShowcaseIcon icon="arrow" label={`View ${title.toLowerCase()}`} onPress={onPress} />}
  </View>;
}

export function EmptySection({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.empty, { color: theme.muted }]}>{children}</Text>;
}

export function SpaceCarousel({ cards, notes, selected, onSelect, onNew }: {
  cards: readonly Card[];
  notes: readonly Note[];
  selected?: SpaceId;
  onSelect(id: SpaceId): void;
  onNew?(): void;
}) {
  const theme = useTheme();
  const { all, find } = useSpaces();
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.spaces} testID="space-carousel">
    {all.map((space) => {
      const { id, name } = space;
      const tint = spaceTint(space, theme);
      const documents = cards.filter((card) => find(card.spaceId).id === id).length;
      const noteCount = notes.filter((note) => find(note.spaceId).id === id).length;
      const counts = `${strings.home.documentCount(documents)}, ${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`;
      return <Pressable key={id} testID={`browse-space-${id}`} accessibilityRole="button" accessibilityLabel={`${name} space, ${counts}`}
        accessibilityState={{ selected: selected === id }}
        onPress={() => onSelect(id)} style={styles.space}>
        <View style={[styles.spaceBack, { backgroundColor: tint }]} />
        <View style={[styles.spaceFront, { backgroundColor: tint, borderColor: selected === id ? theme.accent : theme.border }]}>
          <RetroIcon name="folder" color={theme.accent} />
          <Text style={[styles.rowTitle, { color: theme.text }]}>{name}</Text>
          <Text style={{ color: theme.text, fontSize: TYPE.caption }}>{counts}</Text>
        </View>
      </Pressable>;
    })}
    {onNew && <Pressable testID="new-space" accessibilityRole="button" accessibilityLabel={strings.spaces.newSpace} onPress={onNew} style={styles.space}>
      <View style={[styles.spaceFront, { backgroundColor: theme.surface, borderColor: theme.rosette }]}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>+ {strings.spaces.newSpace}</Text>
      </View>
    </Pressable>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  artwork: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  row: { minHeight: 68, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 48, height: 48, borderRadius: RADIUS.sm, overflow: 'hidden' },
  noteIcon: { alignItems: 'center', justifyContent: 'center' },
  pin: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: TYPE.body, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.sm },
  sectionTitle: { flex: 1, fontSize: TYPE.section + 2, fontWeight: '700' },
  empty: { paddingVertical: SPACE.md, fontSize: TYPE.secondary },
  spaces: { gap: SPACE.md, paddingVertical: 10 },
  space: { width: 148, paddingTop: SPACE.sm, paddingEnd: 5 },
  spaceBack: { position: 'absolute', top: 0, start: 7, end: 0, bottom: 8, borderRadius: RADIUS.md, transform: [{ rotate: '3deg' }], opacity: 0.68 },
  spaceFront: { flex: 1, gap: 6, padding: SPACE.md, minHeight: 111, borderRadius: RADIUS.md, borderWidth: 1 },
});
