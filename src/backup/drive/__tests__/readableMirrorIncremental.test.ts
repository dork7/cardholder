import { fields, image, images, makeStore } from '../../../../test/fixtures';
import { fakeAuth, fakeDrive } from '../../../../test/fakeDrive';
import { base64, utf8 } from '../../../crypto/bytes';
import { DAY_MS, RECENTLY_DELETED_DAYS } from '../../../config';
import { createSettings } from '../../../storage/settings';
import { createDriveBackup, loadDriveBackup } from '../driveBackup';
import { DocumentDetails, MirrorState } from '../readableMirror';

// #181: readable-mode runs change only what differs from the saved mirror state.

const text = (bytes: Uint8Array) => utf8.decode(bytes);
const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 lease'));

async function setup() {
  const made = await makeStore();
  const settings = createSettings(made.db);
  const drive = fakeDrive();
  const { auth } = fakeAuth();
  let now = 40 * DAY_MS;
  const backup = createDriveBackup({
    store: made.store, notes: made.notes, settings, auth, notifyOverdue: jest.fn(async () => {}), schedule: jest.fn(async () => {}),
    connect: () => drive.client,
    secret: { get: async () => null, set: async () => {} },
    now: () => now,
  });
  const config = () => loadDriveBackup(settings);
  const mirror = async () => (await config())!.mirror as MirrorState;
  // Every Drive id the mirror state has recorded, across every run so far.
  const recorded = new Set<string>();
  const remember = async () => {
    const state = await mirror();
    for (const space of Object.values(state.spaces)) {
      recorded.add(space.folderId);
      if (space.notesFolderId) recorded.add(space.notesFolderId);
    }
    for (const doc of Object.values(state.documents)) {
      recorded.add(doc.folderId);
      for (const file of Object.values(doc.files)) recorded.add(file!.id);
    }
    for (const note of Object.values(state.notes)) recorded.add(note.id);
  };
  const changing = ['upload', 'replace', 'rename', 'move', 'trash', 'createFolder', 'remove'] as const;
  const calls = () => Object.fromEntries(changing.map((name) => [name, (drive.client[name] as jest.Mock).mock.calls]));
  const clear = () => changing.forEach((name) => (drive.client[name] as jest.Mock).mockClear());
  const run = async () => {
    clear();
    now += DAY_MS;
    made.advance(DAY_MS);
    expect(await backup.run()).toBe('done');
    // Only recorded ids are ever replaced, renamed, moved or trashed; nothing is ever removed for good.
    for (const name of ['replace', 'rename', 'move', 'trash'] as const) {
      for (const [id] of (drive.client[name] as jest.Mock).mock.calls) expect(recorded).toContain(id);
    }
    expect(drive.client.remove).not.toHaveBeenCalled();
    await remember();
  };
  const enable = async () => {
    expect(await backup.enable({ frequency: 'daily', allowMobileData: false, mode: 'readable' })).toBe('enabled');
    await remember();
  };
  return { ...made, drive, backup, enable, run, calls, mirror, advanceStore: made.advance };
}

type Drive = ReturnType<typeof fakeDrive>;
type Tree = { [name: string]: Tree | 'file' };

function tree(drive: Drive, parent: string | null = null): Tree {
  const out: Tree = {};
  for (const [id, folder] of drive.folders) if (!folder.trashed && folder.parent === parent) out[`${folder.name}/`] = tree(drive, id);
  for (const file of drive.files.values()) if (!file.trashed && file.parent === parent) out[file.name] = 'file';
  return out;
}
const top = (drive: Drive) => tree(drive)['Doc Keeper Backups/'] as Tree;
const details = (drive: Drive, fileId: string) => JSON.parse(text(drive.files.get(fileId)!.bytes)) as DocumentDetails;

async function library(t: Awaited<ReturnType<typeof setup>>) {
  const { store, notes } = t;
  const sara = await store.createPerson('Sara');
  const work = await store.spaces.save(null, 'Work', 'sage');
  const passport = await store.create(fields({ name: 'Passport', personId: sara.id }), images('passport', true));
  const lease = await store.create(fields({ name: 'Lease', spaceId: 'travel' }),
    { ...images('cover'), pdf: { pdfBase64, pageCount: 2, coverPage: 0 } });
  const profileCard = await store.create(fields({ name: 'Sara', personId: sara.id, spaceId: 'family',
    profile: { dateOfBirth: '1990-05-04', bloodGroup: 'AB-', template: 'contact', conditions: [], allergies: [], medications: [],
      medicalNotes: '', mobile: '', email: '', address: '', emergencyContacts: [], visibleFields: [] } }),
  { ...images('drawn'), profilePhoto: image('face', 1) });
  const badge = await store.create(fields({ name: 'Badge', spaceId: work.id }), images('badge'));
  await notes.save('note-a', { title: 'Visa checklist', body: 'Photos', spaceId: 'travel' });
  await notes.save('note-w', { title: 'Desk', body: 'Third floor', spaceId: work.id });
  return { sara, work, passport, lease, profileCard, badge };
}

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
