import { makeStore } from '../../../test/fixtures';
import { decodeBackup, encodeBackup } from '../../backup/backupFile';
import { applySnapshot, buildSnapshot } from '../../backup/backupService';
import { createCardStore } from '../cardStore';

test('standalone tags are sealed, deduplicated, and survive a backup restore', async () => {
  const phone = await makeStore();
  expect(await phone.store.tags.add('  Travel   plans ')).toBe('Travel plans');
  expect(await phone.store.tags.add('travel plans')).toBe('Travel plans');
  expect(await phone.store.tags.list()).toEqual(['Travel plans']);
  const row = await phone.db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'savedTags'", []);
  expect(row?.value).not.toContain('Travel plans');
  expect(await createCardStore(phone).tags.list()).toEqual(['Travel plans']);

  const bytes = await encodeBackup(await buildSnapshot(phone.store, 42, phone.notes), 'tags', { iterations: 1_000 });
  const destination = await makeStore();
  await applySnapshot(destination.store, await decodeBackup(bytes, 'tags'), 'replace', destination.notes);
  expect(await destination.store.tags.list()).toEqual(['Travel plans']);
  await destination.store.tags.remove('TRAVEL PLANS');
  expect(await destination.store.tags.list()).toEqual([]);
});
