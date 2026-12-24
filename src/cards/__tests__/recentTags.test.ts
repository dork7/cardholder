import { fields, images, importEntry, makeCard, makeStore } from '../../../test/fixtures';
import { applySnapshot, buildSnapshot } from '../../backup/backupService';
import { removeTagEverywhere } from '../batch';
import { createCardStore } from '../cardStore';
import { recentTagsInUse } from '../recentTags';

test('tags are recent once saved on a new document or added to a saved one, newest first', async () => {
  const { store } = await makeStore();
  expect(await store.tags.recent()).toEqual([]);
  const card = await store.create(fields({ tags: ['ID', 'Travel'] }), images('a'));
  expect(await store.tags.recent()).toEqual(['Travel', 'ID']);
  await store.update(card.id, fields({ tags: ['ID', 'Travel', 'Work'] }));
  expect(await store.tags.recent()).toEqual(['Work', 'Travel', 'ID']);
});

test('saving a document without adding a tag leaves the order alone', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields({ tags: ['ID'] }), images('a'));
  await store.create(fields({ tags: ['Travel'] }), images('b'));
  await store.update(card.id, fields({ name: 'Renamed', tags: ['id'] }));
  expect(await store.tags.recent()).toEqual(['Travel', 'ID']);
});

test('using a tag again moves it to the front without a repeat, ignoring case', async () => {
  const { store } = await makeStore();
  await store.create(fields({ tags: ['ID', 'Travel'] }), images('a'));
  await store.tags.markUsed('id');
  expect(await store.tags.recent()).toEqual(['id', 'Travel']);
});

test('recent tags are sealed, outlive a restart and do not count as a change to back up', async () => {
  const phone = await makeStore();
  await phone.store.tags.markUsed('Travel');
  const rows = await phone.db.getAllAsync<{ value: string }>('SELECT value FROM settings', []);
  expect(rows).toHaveLength(1);
  expect(rows[0].value).not.toContain('Travel');
  expect(await createCardStore(phone).tags.recent()).toEqual(['Travel']);
  expect(await phone.store.lastChangeAt()).toBeNull();
});

test('an unreadable list of recent tags starts again and never stops a document saving', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { store, db } = await makeStore();
  await db.runAsync("INSERT INTO settings (key, value) VALUES ('recentTags', 'broken')", []);
  const card = await store.create(fields({ tags: ['ID'] }), images('a'));
  await store.update(card.id, fields({ tags: ['ID', 'Travel'] }));
  expect((await store.get(card.id))?.tags).toEqual(['ID', 'Travel']);
  expect(await store.tags.recent()).toEqual(['Travel', 'ID']);
  warn.mockRestore();
});

test('restoring a backup is not a use, and replacing the library forgets the old ones', async () => {
  const { store, notes } = await makeStore();
  await store.create(fields({ tags: ['Old'] }), images('a'));
  await store.insertMany([importEntry('merged', { tags: ['Imported'] })], { replace: false });
  expect(await store.tags.recent()).toEqual(['Old']);
  await applySnapshot(store, await buildSnapshot(store, 42, notes), 'replace', notes);
  expect(await store.tags.recent()).toEqual([]);
});

describe('recentTagsInUse', () => {
  const cards = [makeCard({ id: 'a', tags: ['ID', 'Travel'] }), makeCard({ id: 'b', tags: ['Work', 'Car'] })];

  test('gives the three newest', () => {
    expect(recentTagsInUse(['Car', 'ID', 'Work', 'Travel'], cards)).toEqual(['Car', 'ID', 'Work']);
  });

  test('skips tags no document has, so an older one takes the place, and spells them as the documents do', () => {
    expect(recentTagsInUse(['Gone', 'id', 'Work'], cards)).toEqual(['ID', 'Work']);
    expect(recentTagsInUse(['Gone'], cards)).toEqual([]);
  });

  test('a deleted tag drops out', async () => {
    const { store } = await makeStore();
    await store.create(fields({ tags: ['ID', 'Travel'] }), images('a'));
    await removeTagEverywhere(store, await store.list(), 'Travel');
    expect(recentTagsInUse(await store.tags.recent(), await store.list())).toEqual(['ID']);
  });
});
