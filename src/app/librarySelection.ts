import { Removal, Undo } from './undo';
import { fieldsOf } from '../cards/batch';
import type { CardStore } from '../cards/cardStore';
import { deleteAllWithUndo } from '../cards/deleteWithUndo';
import { refreshAfter } from '../cards/refreshAfter';
import { normalizeTags } from '../cards/tags';
import type { Card } from '../cards/types';
import { MAX_TAGS } from '../config';
import { deleteNotesWithUndo } from '../notes/deleteNotesWithUndo';
import type { Note, NoteStore } from '../notes/noteStore';
import { strings } from '../strings';
import { SpaceId, storedSpaceId } from '../spaces/spaces';

export type LibrarySelection = { cards: Card[]; notes: Note[] };
export type LibraryStores = { store: CardStore; notes: NoteStore };

async function applyEach(items: LibrarySelection, applyCard: (card: Card) => Promise<unknown>, applyNote: (note: Note) => Promise<unknown>) {
  let failed = 0;
  for (const card of items.cards) {
    try { await applyCard(card); } catch { failed++; }
  }
  for (const note of items.notes) {
    try { await applyNote(note); } catch { failed++; }
  }
  return failed;
}

export function setSelectionPinned(services: LibraryStores, items: LibrarySelection, pinned: boolean) {
  return applyEach(items, (card) => services.store.setPinned(card.id, pinned), (note) => services.notes.setPinned(note.id, pinned));
}

export function addSelectionTags(services: LibraryStores, items: LibrarySelection, additions: string[]) {
  const combine = (existing: string[]) => {
    const tags = normalizeTags([...existing, ...additions]);
    if (tags.length > MAX_TAGS) throw new Error('Too many tags');
    return tags;
  };
  return applyEach(items, async ({ id }) => {
    const current = await services.store.get(id);
    if (current) await services.store.update(id, { ...fieldsOf(current), tags: combine(current.tags) });
  }, async ({ id }) => {
    const current = await services.notes.get(id);
    if (current) await services.notes.setTags(id, combine(current.tags));
  });
}

export async function deleteLibrarySelection(services: LibraryStores, undo: Undo, items: LibrarySelection, refresh: () => Promise<void>) {
  const { cards, notes } = items;
  if (!notes.length) return deleteAllWithUndo(services.store, undo, cards, refresh);
  const noteIds = notes.map(({ id }) => id);
  if (!cards.length) return deleteNotesWithUndo(services.notes, undo, noteIds, refresh);

  const removals: Removal[] = [];
  const capture = { offer: (removal: Removal) => { removals.push(removal); } };
  const deferRefresh = async () => {};
  // Save notes before deleting their linked documents. Reverse the order on Undo so their links
  // can be restored after the documents are active again.
  const failedNotes = await deleteNotesWithUndo(services.notes, capture, noteIds, deferRefresh);
  const failedDocs = await deleteAllWithUndo(services.store, capture, cards, deferRefresh);
  const failed = failedNotes + failedDocs;
  if (removals.length) {
    undo.offer({
      message: strings.selection.deleted(cards.length + notes.length - failed),
      failure: 'undoSelection',
      undo: async () => {
        let undoFailed = false;
        for (const removal of [...removals].reverse()) {
          try { await removal.undo(); } catch { undoFailed = true; }
        }
        await refreshAfter(refresh, 'undo');
        if (undoFailed) throw new Error('Some items could not be restored');
      },
    });
  }
  await refreshAfter(refresh, 'delete');
  return failed;
}

export async function moveLibrarySelection(
  services: LibraryStores,
  undo: Undo,
  items: LibrarySelection,
  destination: SpaceId,
  refresh: () => Promise<void>,
) {
  const moved: (() => Promise<void>)[] = [];
  const move = async (store: Pick<CardStore | NoteStore, 'get' | 'setSpace'>, id: string) => {
    const item = await store.get(id);
    if (!item) throw new Error('Item no longer exists');
    const previous = storedSpaceId(item.spaceId);
    if (previous === destination) return;
    await store.setSpace(id, destination);
    moved.push(async () => {
      const current = await store.get(id);
      if (current && storedSpaceId(current.spaceId) === destination) await store.setSpace(id, previous);
    });
  };
  const failed = await applyEach(items, (card) => move(services.store, card.id), (note) => move(services.notes, note.id));
  if (moved.length) {
    undo.offer({
      message: strings.selection.moved(moved.length),
      failure: 'undoMove',
      undo: async () => {
        let restoreFailed = false;
        for (const restore of moved) {
          try { await restore(); } catch { restoreFailed = true; }
        }
        await refreshAfter(refresh, 'undo');
        if (restoreFailed) throw new Error('Some items could not be moved back');
      },
    });
  }
  await refreshAfter(refresh, 'move');
  return { moved: moved.length, failed };
}
