import { fields, images, makeStore } from '../../../test/fixtures';
import { strings } from '../../strings';
import { moveLibrarySelection } from '../librarySelection';
import { createUndo } from '../undo';

test('a failed move leaves other changes in place and one Undo restores their separate Spaces', async () => {
  const phone = await makeStore();
  const failed = await phone.store.create(fields({ spaceId: 'travel', name: 'Failed' }), images('failed'));
  const moved = await phone.store.create(fields({ spaceId: 'personal', name: 'Moved' }), images('moved'));
  const note = await phone.notes.save('booking', { spaceId: 'family', title: 'Booking', body: 'Bring ID' });
  await phone.notes.setDocument(note.id, moved.id);
  const undo = createUndo();
  jest.spyOn(phone.store, 'setSpace').mockRejectedValueOnce(new Error('Disk failure'));

  expect(await moveLibrarySelection(phone, undo, { cards: [failed, moved], notes: [note] }, 'home', async () => {}))
    .toEqual({ moved: 2, failed: 1 });
  expect(undo.current()?.message).toBe(strings.selection.moved(2));
  expect(await phone.store.get(failed.id)).toMatchObject({ spaceId: 'travel' });
  expect(await phone.store.get(moved.id)).toMatchObject({ spaceId: 'home' });
  expect(await phone.notes.get(note.id)).toMatchObject({ spaceId: 'home', documentId: moved.id });
  await phone.notes.save(note.id, { title: 'Updated', body: 'Keep this edit' });
  await undo.undo();
  expect(await phone.store.get(moved.id)).toMatchObject({ spaceId: 'personal', name: 'Moved' });
  expect(await phone.notes.get(note.id)).toMatchObject({ spaceId: 'family', title: 'Updated', body: 'Keep this edit' });
});
