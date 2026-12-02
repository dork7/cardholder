import { fields, images, makeStore } from '../../../test/fixtures';
import { decodeBackup, encodeBackup } from '../../backup/backupFile';
import { applySnapshot, buildSnapshot } from '../../backup/backupService';
import { createCardStore } from '../../cards/cardStore';
import { SpaceNameError } from '../spaceStore';

test('custom Spaces are unique, sealed and persist their identity through a rename', async () => {
  const phone = await makeStore();
  await expect(phone.store.spaces.save(null, ' HOME ', 'rose')).rejects.toBeInstanceOf(SpaceNameError);
  const space = await phone.store.spaces.save(null, ' Private collection ', 'rose');
  await expect(phone.store.spaces.save(null, 'private collection', 'blue')).rejects.toBeInstanceOf(SpaceNameError);
  const row = await phone.db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'customSpaces'", []);
  expect(row?.value).not.toContain('Private collection');
  const reopened = createCardStore(phone);
  expect(await reopened.spaces.list()).toEqual([{ ...space, name: 'Private collection' }]);
  expect(await reopened.spaces.save(space.id, 'Current collection', 'graphite'))
    .toEqual({ id: space.id, name: 'Current collection', color: 'graphite' });
});

test('deleting a Space moves current and deleted documents plus notes to Personal', async () => {
  const phone = await makeStore();
  const space = await phone.store.spaces.save(null, 'Trips', 'blue');
  const current = await phone.store.create(fields({ name: 'Passport', tags: ['Travel'], spaceId: space.id }), images('passport'));
  const deleted = await phone.store.create(fields({ name: 'Pass', spaceId: space.id }), images('pass'));
  await phone.store.moveToRecentlyDeleted(deleted.id);
  await phone.notes.save('note', { title: 'Travel note', body: 'Call', spaceId: space.id });
  await phone.notes.setDocument('note', current.id);
  await Promise.all([
    phone.store.spaces.remove(space.id),
    phone.notes.save('note', { title: 'Travel note', body: 'Call tomorrow', spaceId: space.id }),
  ]);
  expect(await phone.store.spaces.list()).toEqual([]);
  expect(await phone.store.get(current.id)).toMatchObject({ name: 'Passport', tags: ['Travel'], spaceId: 'personal' });
  expect(await phone.store.listRecentlyDeleted()).toMatchObject([{ id: deleted.id, spaceId: 'personal' }]);
  expect(await phone.notes.get('note')).toMatchObject({ body: 'Call tomorrow', documentId: current.id, spaceId: 'personal' });
});

test.each(['merge', 'replace'] as const)('a backup %s retains custom Spaces and their assignments', async (mode) => {
  const source = await makeStore();
  const space = await source.store.spaces.save(null, 'Collection', 'rose');
  const card = await source.store.create(fields({ name: 'Receipt', spaceId: space.id }), images('receipt'));
  await source.notes.save('note', { title: 'Title', body: 'Text', spaceId: space.id });
  const snapshot = await buildSnapshot(source.store, 42, source.notes);
  const bytes = await encodeBackup(snapshot, 'space test', { iterations: 1_000 });

  const destination = await makeStore();
  const local = mode === 'merge' ? await destination.store.spaces.save(null, 'Collection', 'sand') : null;
  await applySnapshot(destination.store, await decodeBackup(bytes, 'space test'), mode, destination.notes);
  const expected = local ?? space;
  expect(await destination.store.spaces.list()).toEqual([expected]);
  expect(await destination.store.get(card.id)).toMatchObject({ spaceId: expected.id });
  expect(await destination.notes.get('note')).toMatchObject({ spaceId: expected.id });
});

test('moving documents and notes into a custom Space keeps them there; a deleted Space falls back to Personal', async () => {
  const phone = await makeStore();
  const space = await phone.store.spaces.save(null, 'Trips', 'blue');
  const card = await phone.store.create(fields({ name: 'Passport' }), images('passport'));
  await phone.notes.save('note', { title: 'Packing', body: 'Socks' });
  await phone.store.setSpace(card.id, space.id);
  await phone.notes.setSpace('note', space.id);
  expect((await phone.store.get(card.id))?.spaceId).toBe(space.id);
  expect((await phone.notes.get('note'))?.spaceId).toBe(space.id);

  await phone.store.spaces.remove(space.id);
  await phone.store.setSpace(card.id, space.id);
  await phone.notes.setSpace('note', space.id);
  expect((await phone.store.get(card.id))?.spaceId).toBe('personal');
  expect((await phone.notes.get('note'))?.spaceId).toBe('personal');
});
