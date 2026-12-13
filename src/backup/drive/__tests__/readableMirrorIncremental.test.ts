import { fields, image, images } from '../../../../test/fixtures';
import { DAY_MS, RECENTLY_DELETED_DAYS } from '../../../config';
import { details, library, setup, text, top, tree } from '../../../../test/readableMirrorHarness';
import { batchItem, saveBatch } from '../../../share/batchImport';

jest.mock('react-native-image-crop-picker', () => ({ openPicker: jest.fn() }));

test('a file imported into a chosen Space is copied into the readable mirror on its next run', async () => {
  const t = await setup();
  await t.enable();
  const item = batchItem({ path: 'file:///cache/shared/lease.pdf', mimeType: 'application/pdf', fileName: 'lease.pdf' },
    { tags: '', personId: null, spaceId: 'travel' });
  const result = await saveBatch(t.store, [item], () => {}, async () => ({ ...images('cover'),
    pdf: { pdfBase64: 'JVBERi0xLjQ=', pageCount: 1, coverPage: 0 } }));
  expect(result.saved).toHaveLength(1);
  expect((await t.mirror()).documents[result.saved[0].id]).toBeUndefined();
  await t.run();
  expect(top(t.drive)['Travel/']).toMatchObject({ 'lease/': { 'lease.pdf': 'file', 'details.json': 'file' } });
  expect((await t.mirror()).documents[result.saved[0].id]).toBeDefined();
});

// #181: readable-mode runs change only what differs from the saved mirror state.

test('a run with nothing changed makes no uploads, replaces, renames, moves or trashes, and loads no pictures', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  const before = tree(t.drive);
  const loadImage = jest.spyOn(t.store, 'loadImage');
  const loadPdf = jest.spyOn(t.store, 'loadPdf');
  await t.run();
  expect(t.calls()).toEqual({ upload: [], replace: [], rename: [], move: [], trash: [], createFolder: [], remove: [] });
  expect(loadImage).not.toHaveBeenCalled();
  expect(loadPdf).not.toHaveBeenCalled();
  expect(tree(t.drive)).toEqual(before);
  await t.run();
  expect(t.calls()).toMatchObject({ upload: [], replace: [], rename: [], move: [] });
});

test('editing one document replaces only that document\'s changed files', async () => {
  const t = await setup();
  const { passport } = await library(t);
  await t.enable();
  const doc = (await t.mirror()).documents[passport.id];
  await t.store.update(passport.id, fields({ name: 'Passport', personId: passport.personId }),
    { front: { ...image('new-front'), thumbJpegBase64: image('t').jpegBase64 } });
  await t.run();
  const replaced = t.calls().replace.map(([id]) => id).sort();
  expect(replaced).toEqual([doc.files.front!.id, doc.files.details!.id].sort());
  expect(t.calls()).toMatchObject({ upload: [], rename: [], move: [] });
  expect(text(t.drive.files.get(doc.files.front!.id)!.bytes)).toBe('JPEG:new-front');
  expect(text(t.drive.files.get(doc.files.back!.id)!.bytes)).toBe('JPEG:passport-back');
});

test('a change outside the document (a renamed person) replaces only its details.json', async () => {
  const t = await setup();
  const { passport, sara } = await library(t);
  await t.enable();
  await t.store.renamePerson(sara.id, 'Sara K');
  await t.run();
  const state = await t.mirror();
  // The profile card belongs to Sara too, so its details.json changes; no picture does.
  const replaced = new Set(t.calls().replace.map(([id]) => id));
  expect(replaced).toContain(state.documents[passport.id].files.details!.id);
  expect(replaced).not.toContain(state.documents[passport.id].files.front!.id);
  expect(replaced).not.toContain(state.documents[passport.id].files.back!.id);
  expect(details(t.drive, state.documents[passport.id].files.details!.id).person?.name).toBe('Sara K');
  expect(t.calls().upload).toEqual([]);
});

test('a note edit replaces only that note', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  await t.notes.save('note-a', { title: 'Visa checklist', body: 'Photos and forms', spaceId: 'travel' });
  await t.run();
  const state = await t.mirror();
  expect(t.calls().replace.map(([id]) => id)).toEqual([state.notes['note-a'].id]);
  expect(text(t.drive.files.get(state.notes['note-a'].id)!.bytes)).toContain('Photos and forms');
});

test('a renamed document renames its folder and its PDF, keeping the ids', async () => {
  const t = await setup();
  const { lease } = await library(t);
  await t.enable();
  const doc = (await t.mirror()).documents[lease.id];
  await t.store.update(lease.id, fields({ name: 'Flat lease', spaceId: 'travel' }));
  await t.run();
  expect(t.calls().upload).toEqual([]);
  expect(t.calls().rename).toEqual(expect.arrayContaining([[doc.folderId, 'Flat lease'], [doc.files.pdf!.id, 'Flat lease.pdf']]));
  expect(top(t.drive)['Travel/']).toMatchObject({ 'Flat lease/': { 'Flat lease.pdf': 'file', 'details.json': 'file' } });
  expect(details(t.drive, doc.files.details!.id).files).toEqual({ pdf: 'Flat lease.pdf' });
  // The PDF itself didn't change.
  expect(t.calls().replace.map(([id]) => id)).toEqual([doc.files.details!.id]);
});

test('a document moved to another Space moves its folder; a note moved moves its file', async () => {
  const t = await setup();
  const { passport } = await library(t);
  await t.enable();
  const state = await t.mirror();
  await t.store.setSpace(passport.id, 'home');
  await t.notes.setSpace('note-a', 'home');
  await t.run();
  expect(t.calls().upload).toEqual([]);
  expect(t.calls().move).toEqual(expect.arrayContaining([[state.documents[passport.id].folderId, state.spaces.home.folderId]]));
  const after = await t.mirror();
  expect(after.documents[passport.id]).toMatchObject({ folderId: state.documents[passport.id].folderId, spaceId: 'home' });
  expect(after.notes['note-a']).toMatchObject({ id: state.notes['note-a'].id, spaceId: 'home' });
  expect(top(t.drive)['Personal/']).toEqual({});
  expect(top(t.drive)['Home/']).toEqual({ 'Passport/': { 'front.jpg': 'file', 'back.jpg': 'file', 'details.json': 'file' },
    'Notes/': { 'Visa checklist.md': 'file' } });
  expect(top(t.drive)['Travel/']).toMatchObject({ 'Notes/': {} });
});

test('a renamed custom Space renames its folder', async () => {
  const t = await setup();
  const { work } = await library(t);
  await t.enable();
  const folderId = (await t.mirror()).spaces[work.id].folderId;
  await t.store.spaces.save(work.id, 'Office', 'sage');
  await t.run();
  expect(t.calls().rename).toEqual([[folderId, 'Office']]);
  expect(t.calls()).toMatchObject({ upload: [], move: [], createFolder: [] });
  expect(top(t.drive)['Office/']).toMatchObject({ 'Badge/': {}, 'Notes/': { 'Desk.md': 'file' } });
  expect(top(t.drive)['Work/']).toBeUndefined();
});

test('a deleted custom Space\'s documents and notes move into Personal, and its folder is trashed', async () => {
  const t = await setup();
  const { work, badge } = await library(t);
  await t.enable();
  const state = await t.mirror();
  await t.store.spaces.remove(work.id);
  await t.run();
  expect(t.calls().upload).toEqual([]);
  expect(t.calls().move).toEqual(expect.arrayContaining([[state.documents[badge.id].folderId, state.spaces.personal.folderId]]));
  expect(t.calls().trash).toEqual([[state.spaces[work.id].folderId]]);
  expect(top(t.drive)['Work/']).toBeUndefined();
  expect(top(t.drive)['Personal/']).toMatchObject({ 'Badge/': { 'front.jpg': 'file', 'details.json': 'file' }, 'Notes/': { 'Desk.md': 'file' } });
  expect((await t.mirror()).spaces[work.id]).toBeUndefined();
  expect(t.drive.folders.get(state.spaces[work.id].folderId)!.trashed).toBe(true);
});

test('a deleted document stays while in Recently deleted, then is trashed once erased', async () => {
  const t = await setup();
  const { passport } = await library(t);
  await t.enable();
  const doc = (await t.mirror()).documents[passport.id];
  await t.store.moveToRecentlyDeleted(passport.id);
  await t.run();
  expect(t.calls()).toMatchObject({ upload: [], replace: [], rename: [], move: [], trash: [] });
  expect(top(t.drive)['Personal/']).toHaveProperty(['Passport/']);
  // Restored from Recently deleted: nothing to do.
  await t.store.restore(passport.id);
  await t.run();
  expect(t.calls()).toMatchObject({ upload: [], replace: [], trash: [] });
  await t.store.moveToRecentlyDeleted(passport.id);
  await t.store.erase(passport.id);
  await t.run();
  expect(t.calls().trash).toEqual([[doc.folderId]]);
  expect(t.drive.folders.get(doc.folderId)!.trashed).toBe(true);
  expect(t.drive.folders.has(doc.folderId)).toBe(true); // in Drive's trash, not deleted
  expect((await t.mirror()).documents[passport.id]).toBeUndefined();
  await t.run();
  expect(t.calls().trash).toEqual([]);
});

test('a deleted document is trashed once it has been in Recently deleted for 30 days', async () => {
  const t = await setup();
  const { badge } = await library(t);
  await t.enable();
  const doc = (await t.mirror()).documents[badge.id];
  await t.store.moveToRecentlyDeleted(badge.id);
  t.advanceStore((RECENTLY_DELETED_DAYS - 2) * DAY_MS);
  expect(await t.store.purgeRecentlyDeleted()).toBe(0);
  await t.run();
  expect(t.calls().trash).toEqual([]);
  t.advanceStore(2 * DAY_MS);
  expect(await t.store.purgeRecentlyDeleted()).toBe(1);
  await t.run();
  expect(t.calls().trash).toEqual([[doc.folderId]]);
});

test('a deleted custom Space\'s folder stays while a recorded document in it is in Recently deleted', async () => {
  const t = await setup();
  const { work, badge } = await library(t);
  await t.enable();
  const state = await t.mirror();
  await t.store.moveToRecentlyDeleted(badge.id);
  await t.store.spaces.remove(work.id);
  await t.run();
  // The note moved out; the deleted document stays where it was, so the folder stays too.
  expect(t.calls().trash).toEqual([]);
  expect(top(t.drive)['Work/']).toMatchObject({ 'Badge/': { 'front.jpg': 'file', 'details.json': 'file' } });
  expect(top(t.drive)['Personal/']).toMatchObject({ 'Notes/': { 'Desk.md': 'file' } });
  await t.store.erase(badge.id);
  await t.run();
  expect(t.calls().trash.map(([id]) => id).sort()).toEqual([state.documents[badge.id].folderId, state.spaces[work.id].folderId].sort());
  expect(top(t.drive)['Work/']).toBeUndefined();
});

test('a deleted note is trashed on the next run', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  const id = (await t.mirror()).notes['note-a'].id;
  await t.notes.remove('note-a');
  await t.run();
  expect(t.calls().trash).toEqual([[id]]);
  expect(t.drive.files.get(id)!.trashed).toBe(true);
  expect((await t.mirror()).notes['note-a']).toBeUndefined();
});

test('a new document and note are created beside the existing ones', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  await t.store.create(fields({ name: 'Visa', spaceId: 'travel' }), images('visa'));
  await t.notes.save('note-n', { title: 'Hotels', body: 'Two nights', spaceId: 'travel' });
  await t.run();
  expect(t.calls().upload.map(([, name]) => name).sort()).toEqual(['Hotels.md', 'details.json', 'front.jpg']);
  expect(t.calls()).toMatchObject({ replace: [], rename: [], move: [], trash: [] });
  expect(Object.keys(top(t.drive)['Travel/']).sort()).toEqual(['Lease/', 'Notes/', 'Visa/']);
});

test('a new document doesn\'t take the name of one still in Recently deleted', async () => {
  const t = await setup();
  const { passport } = await library(t);
  await t.enable();
  await t.store.moveToRecentlyDeleted(passport.id);
  const second = await t.store.create(fields({ name: 'Passport' }), images('new-passport'));
  await t.run();
  expect(Object.keys(top(t.drive)['Personal/']).sort()).toEqual(['Passport (2)/', 'Passport/']);
  await t.store.erase(passport.id);
  await t.run();
  // Once the old one has left, the new one takes the plain name.
  expect(t.calls().rename).toEqual([[(await t.mirror()).documents[second.id].folderId, 'Passport']]);
  expect(Object.keys(top(t.drive)['Personal/'])).toEqual(['Passport/']);
});

test('a removed back trashes only back.jpg', async () => {
  const t = await setup();
  const { passport } = await library(t);
  await t.enable();
  const doc = (await t.mirror()).documents[passport.id];
  await t.store.update(passport.id, fields({ name: 'Passport', personId: passport.personId }), { back: null });
  await t.run();
  expect(t.calls().trash).toEqual([[doc.files.back!.id]]);
  expect(t.calls().replace.map(([id]) => id)).toEqual([doc.files.details!.id]);
  expect(t.calls().upload).toEqual([]);
});
