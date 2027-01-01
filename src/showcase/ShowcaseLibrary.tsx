import { useRouter } from 'expo-router';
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
import { SelectionMark } from '../ui/SelectionMark';
import { RetroIcon } from '../ui/RetroIcon';
import { Text } from '../ui/Text';
import { RADIUS, TYPE, useTheme } from '../ui/theme';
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
  const theme = useTheme();
  const router = useRouter();
  const name = displayName(card);
  const pin = () => void services.store.setPinned(card.id, !card.pinned).then(refresh).catch(() => showError(card.pinned ? 'unpin' : 'pin', null));
  return <View style={[styles.row, { borderColor: theme.border }]}>
    <Pressable style={[styles.rowLink, selection?.selected && { backgroundColor: theme.bannerBg }]} accessibilityRole="button"
      accessibilityLabel={name} accessibilityHint={subtitle}
      accessibilityState={selection?.active ? { selected: selection.selected } : undefined} disabled={selection?.disabled}
      onLongPress={selection?.toggle} onPress={() => selection?.active ? selection.toggle() : router.push(`/card/${card.id}`)}
      testID={selection && `space-document-${card.id}`}>
      {selection?.active && <SelectionMark selected={selection.selected} testID={`select-mark-document:${card.id}`} />}
      <View style={styles.thumb}><DocumentArtwork card={card} /></View>
      <RowText name={name} spaceId={card.spaceId} showSpace={!inSpace} subtitle={subtitle} />
    </Pressable>
    {!selection?.active && <ShowcasePin pinned={card.pinned} onPress={pin} />}
  </View>;
}

export function ShowcaseNoteRow({ note, subtitle, selection, inSpace = false }: { note: Note; subtitle?: string; selection?: RowSelection; inSpace?: boolean }) {
  const { services, refresh } = useApp();
  const theme = useTheme();
  const router = useRouter();
  const { find } = useSpaces();
  const name = note.title.trim() || strings.notes.untitled;
  const pin = () => void services.notes.setPinned(note.id, !note.pinned).then(refresh).catch(() => showError(note.pinned ? 'unpin' : 'pin', null));
  return <View style={[styles.row, { borderColor: theme.border }]}>
    <Pressable style={[styles.rowLink, selection?.selected && { backgroundColor: theme.bannerBg }]} accessibilityRole="button"
      accessibilityLabel={name} accessibilityHint={subtitle}
      accessibilityState={selection?.active ? { selected: selection.selected } : undefined} disabled={selection?.disabled}
      onLongPress={selection?.toggle} onPress={() => selection?.active ? selection.toggle() : router.push(`/note-view/${note.id}`)}
      testID={selection && `space-note-${note.id}`}>
      {selection?.active && <SelectionMark selected={selection.selected} testID={`select-mark-note:${note.id}`} />}
      <View style={[styles.thumb, styles.noteIcon, { backgroundColor: spaceTint(find(note.spaceId), theme) }]}>
        <RetroIcon name="note" color={theme.accent} />
      </View>
      <RowText name={name} spaceId={note.spaceId} showSpace={!inSpace} subtitle={subtitle} />
    </Pressable>
    {!selection?.active && <ShowcasePin pinned={note.pinned} onPress={pin} />}
  </View>;
}

export function ShowcasePin({ pinned, onPress, disabled = false }: { pinned: boolean; onPress(): void; disabled?: boolean }) {
  const theme = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={pinned ? strings.card.unpin : strings.card.pin}
    accessibilityState={{ selected: pinned, disabled }} disabled={disabled} onPress={onPress} style={styles.pin}>
    <RetroIcon name="pin" size={20} color={pinned ? theme.accent : theme.muted} />
  </Pressable>;
}

function RowText({ name, spaceId, showSpace, subtitle }: { name: string; spaceId?: SpaceId; showSpace: boolean; subtitle?: string }) {
  const theme = useTheme();
  const { find } = useSpaces();
  return <View style={styles.rowCopy}>
    <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={2}>{name}</Text>
    {showSpace && <Text style={{ color: theme.muted, fontSize: TYPE.secondary }}>{strings.spaces.rowSpace(find(spaceId).name)}</Text>}
    {!!subtitle && <Text style={{ color: theme.muted, fontSize: TYPE.caption }}>{subtitle}</Text>}
  </View>;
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
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 7 },
  rowLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  thumb: { width: 48, height: 48, borderRadius: RADIUS.sm, overflow: 'hidden' },
  noteIcon: { alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, gap: 2 },
  pin: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: TYPE.body, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { flex: 1, fontSize: TYPE.section + 2, fontWeight: '700' },
  empty: { paddingVertical: 12, fontSize: TYPE.secondary },
  spaces: { gap: 12, paddingVertical: 10 },
  space: { width: 148, paddingTop: 8, paddingEnd: 5 },
  spaceBack: { position: 'absolute', top: 0, start: 7, end: 0, bottom: 8, borderRadius: RADIUS.md, transform: [{ rotate: '3deg' }], opacity: 0.68 },
  spaceFront: { flex: 1, gap: 6, padding: 12, minHeight: 111, borderRadius: RADIUS.md, borderWidth: 1 },
});
