import { Undo } from '../app/undo';
import { refreshAfter } from '../cards/refreshAfter';
import { strings } from '../strings';
import { Note, NoteStore } from './noteStore';

export async function deleteNotesWithUndo(
  store: Pick<NoteStore, 'removeForUndo' | 'restoreRemoved'>,
  undo: Pick<Undo, 'offer'>,
  ids: readonly string[],
  refresh: () => Promise<void>,
): Promise<number> {
  const removed: Note[] = [];
  let failed = 0;
  for (const id of ids) {
    try {
      const note = await store.removeForUndo(id);
      if (note) removed.push(note);
    } catch { failed++; }
  }
  if (removed.length) {
    undo.offer({
      message: strings.notes.deletedSelection(removed.length),
      failure: 'undoNotes',
      undo: async () => {
        let restoreFailed = 0;
        for (const note of removed) {
          try { await store.restoreRemoved(note); } catch { restoreFailed++; }
        }
        await refreshAfter(refresh, 'undo');
        if (restoreFailed) throw new Error('Some notes could not be restored');
      },
    });
  }
  await refreshAfter(refresh, 'delete');
  return failed;
}
