import { utf8 } from '../../../crypto/bytes';
import { library, setup, text, tree } from '../../../../test/readableMirrorHarness';

// #182: the app is the source of truth for what it mirrors. Whatever happened to a recorded file or
// folder in Drive is put back on the next run; nothing in Drive changes the app.

type T = Awaited<ReturnType<typeof setup>>;

// The app's documents, notes, people and Spaces, to show drift never changes them.
async function appData(t: T) {
  const cards = await t.store.list();
  return {
    cards,
    recentlyDeleted: await t.store.listRecentlyDeleted(),
    images: await Promise.all(cards.map((card) => t.store.loadImage(card.id, 'front'))),
    notes: await t.notes.list(),
    people: await t.store.listPeople(),
    spaces: await t.store.spaces.list(),
  };
}

async function drifted() {
  const t = await setup();
  const made = await library(t);
  await t.enable();
  const state = await t.mirror();
  const before = tree(t.drive);
  const app = await appData(t);
  // After the repair run: Drive looks as the first run left it (ids aside), and the app is untouched.
  const repaired = async () => {
    expect(tree(t.drive)).toEqual(before);
    expect(await appData(t)).toEqual(app);
  };
  return { t, ...made, state, repaired };
}

const bytesOf = (t: T, id: string) => text(t.drive.files.get(id)!.bytes);

test('a run with no drift reads one listing per recorded folder and changes nothing', async () => {
  const { t, state } = await drifted();
  await t.run();
  expect(t.calls()).toEqual({ upload: [], replace: [], rename: [], move: [], trash: [], createFolder: [], remove: [] });
  const root = t.drive.findFolderId('Doc Keeper Backups');
  const folders = [root, ...Object.values(state.spaces).flatMap((s) => [s.folderId, s.notesFolderId ?? []].flat()),
    ...Object.values(state.documents).map((doc) => doc.folderId)];
  // At most one listing per recorded folder (a Space folder with nothing recorded in it isn't read),
  // every document folder among them; no per-file lookups.
  const listed = t.reads().list.map(([id]) => id);
  expect(new Set(listed).size).toBe(listed.length);
  expect(folders).toEqual(expect.arrayContaining(listed));
  expect(listed).toEqual(expect.arrayContaining([root, ...Object.values(state.documents).map((doc) => doc.folderId)]));
  expect(t.reads().fileInfo).toEqual([]);
  expect(t.reads().download).toEqual([]);
});

test('a picture whose contents were changed in Drive is replaced with the app\'s, keeping its id', async () => {
  const { t, passport, state, repaired } = await drifted();
  const front = state.documents[passport.id].files.front!;
  t.drive.user.edit(front.id, utf8.encode('scribbled over'));
  const loadImage = jest.spyOn(t.store, 'loadImage');
  await t.run();
  expect(t.calls().replace.map(([id]) => id)).toEqual([front.id]);
  expect(t.calls()).toMatchObject({ upload: [], rename: [], move: [], createFolder: [] });
  expect(bytesOf(t, front.id)).toBe('JPEG:passport');
  // Only the drifted document's pictures were loaded, to put it back.
  expect(new Set(loadImage.mock.calls.map(([id]) => id))).toEqual(new Set([passport.id]));
  loadImage.mockRestore();
  await repaired();
  await t.run();
  expect(t.calls()).toMatchObject({ upload: [], replace: [], rename: [], move: [] });
});

test('a changed PDF, details.json and note are each replaced', async () => {
  const { t, lease, state, repaired } = await drifted();
  const doc = state.documents[lease.id];
  t.drive.user.edit(doc.files.pdf!.id, utf8.encode('not a pdf'));
  t.drive.user.edit(doc.files.details!.id, utf8.encode('{}'));
  t.drive.user.edit(state.notes['note-a'].id, utf8.encode('# Hacked'));
  const before = { pdf: '%PDF-1.7 lease', note: 'Photos' };
  await t.run();
  expect(t.calls().replace.map(([id]) => id).sort()).toEqual([doc.files.pdf!.id, doc.files.details!.id, state.notes['note-a'].id].sort());
  expect(t.calls().upload).toEqual([]);
  expect(bytesOf(t, doc.files.pdf!.id)).toBe(before.pdf);
  expect(JSON.parse(bytesOf(t, doc.files.details!.id)).card.name).toBe('Lease');
  expect(bytesOf(t, state.notes['note-a'].id)).toContain(before.note);
  await repaired();
});

test('a file renamed in Drive gets its name back', async () => {
  const { t, passport, lease, state, repaired } = await drifted();
  const back = state.documents[passport.id].files.back!;
  const pdf = state.documents[lease.id].files.pdf!;
  t.drive.user.rename(back.id, 'reverse side.jpg');
  t.drive.user.rename(pdf.id, 'mine.pdf');
  t.drive.user.rename(state.notes['note-w'].id, 'Desk notes.md');
  await t.run();
  expect(t.calls().rename).toEqual(expect.arrayContaining([[back.id, 'back.jpg'], [pdf.id, 'Lease.pdf'], [state.notes['note-w'].id, 'Desk.md']]));
  expect(t.calls().rename).toHaveLength(3);
  expect(t.calls()).toMatchObject({ upload: [], replace: [], move: [] });
  await repaired();
  expect(await t.mirror()).toEqual(state);
});

test('a file moved elsewhere in Drive is moved back', async () => {
  const { t, passport, badge, state, repaired } = await drifted();
  const front = state.documents[passport.id].files.front!;
  const details = state.documents[badge.id].files.details!;
  // One into another of the app's folders, one out to My Drive, a note into another Space.
  t.drive.user.move(front.id, state.spaces.travel.folderId);
  t.drive.user.move(details.id, null);
  t.drive.user.move(state.notes['note-a'].id, state.spaces.personal.folderId);
  await t.run();
  expect(t.calls().move).toEqual(expect.arrayContaining([
    [front.id, state.documents[passport.id].folderId],
    [details.id, state.documents[badge.id].folderId],
    [state.notes['note-a'].id, state.spaces.travel.notesFolderId],
  ]));
  expect(t.calls().move).toHaveLength(3);
  expect(t.calls()).toMatchObject({ upload: [], replace: [], rename: [] });
  await repaired();
  expect(await t.mirror()).toEqual(state);
});

test('a file that was moved and also renamed or changed is put back whole', async () => {
  const { t, passport, state, repaired } = await drifted();
  const front = state.documents[passport.id].files.front!;
  t.drive.user.move(front.id, null);
  t.drive.user.rename(front.id, 'mine.jpg');
  t.drive.user.edit(front.id, utf8.encode('cropped'));
  await t.run();
  expect(t.calls().move).toEqual([[front.id, state.documents[passport.id].folderId]]);
  expect(t.calls().rename).toEqual([[front.id, 'front.jpg']]);
  expect(t.calls().replace).toEqual([[front.id, expect.anything()]]);
  expect(bytesOf(t, front.id)).toBe('JPEG:passport');
  await repaired();
});

test('a trashed or deleted file is uploaded again', async () => {
  const { t, passport, profileCard, state, repaired } = await drifted();
  const back = state.documents[passport.id].files.back!;
  const photo = state.documents[profileCard.id].files.profilePhoto!;
  const note = state.notes['note-w'];
  await t.drive.user.trash(back.id);
  t.drive.user.remove(photo.id);
  t.drive.user.remove(note.id);
  await t.run();
  expect(t.calls().upload.map(([parent, name]) => [parent, name]).sort()).toEqual([
    [state.documents[passport.id].folderId, 'back.jpg'],
    [state.documents[profileCard.id].folderId, 'photo.jpg'],
    [state.spaces[note.spaceId].notesFolderId, 'Desk.md'],
  ].sort());
  expect(t.calls()).toMatchObject({ replace: [], rename: [], move: [], trash: [] });
  const after = await t.mirror();
  expect(after.documents[passport.id].files.back!.id).not.toBe(back.id);
  expect(bytesOf(t, after.documents[passport.id].files.back!.id)).toBe('JPEG:passport-back');
  expect(bytesOf(t, after.documents[profileCard.id].files.profilePhoto!.id)).toBe('JPEG:face');
  expect(bytesOf(t, after.notes['note-w'].id)).toContain('Third floor');
  // The trashed one is left in Drive's trash.
  expect(t.drive.files.get(back.id)!.trashed).toBe(true);
  await repaired();
});

test('a trashed or deleted document folder is made again with all its files', async () => {
  const { t, passport, lease, state, repaired } = await drifted();
  await t.drive.user.trash(state.documents[passport.id].folderId);
  t.drive.user.remove(state.documents[lease.id].folderId);
  await t.run();
  expect(t.calls().createFolder.map(([name, parent]) => [name, parent]).sort()).toEqual([
    ['Lease', state.spaces.travel.folderId], ['Passport', state.spaces.personal.folderId]]);
  expect(t.calls().upload.map(([, name]) => name).sort()).toEqual(['Lease.pdf', 'back.jpg', 'details.json', 'details.json', 'front.jpg']);
  expect(t.calls()).toMatchObject({ replace: [], rename: [], move: [], trash: [] });
  const after = await t.mirror();
  expect(after.documents[passport.id].folderId).not.toBe(state.documents[passport.id].folderId);
  expect(bytesOf(t, after.documents[lease.id].files.pdf!.id)).toBe('%PDF-1.7 lease');
  await repaired();
  await t.run();
  expect(t.calls()).toMatchObject({ upload: [], replace: [], rename: [], move: [], createFolder: [] });
});

test('a document folder renamed or moved in Drive is put back, keeping its files', async () => {
  const { t, passport, badge, state, repaired } = await drifted();
  t.drive.user.rename(state.documents[passport.id].folderId, 'Old passport');
  t.drive.user.move(state.documents[badge.id].folderId, state.spaces.home.folderId);
  await t.run();
  expect(t.calls().rename).toEqual([[state.documents[passport.id].folderId, 'Passport']]);
  expect(t.calls().move).toEqual([[state.documents[badge.id].folderId, state.spaces[badge.spaceId!].folderId]]);
  expect(t.calls()).toMatchObject({ upload: [], replace: [], createFolder: [] });
  await repaired();
  expect(await t.mirror()).toEqual(state);
});

test('a trashed Space folder is made again with its documents and notes', async () => {
  const { t, lease, state, repaired } = await drifted();
  await t.drive.user.trash(state.spaces.travel.folderId);
  await t.run();
  expect(t.calls().createFolder.map(([name]) => name).sort()).toEqual(['Lease', 'Notes', 'Travel']);
  expect(t.calls().upload.map(([, name]) => name).sort()).toEqual(['Lease.pdf', 'Visa checklist.md', 'details.json']);
  const after = await t.mirror();
  expect(after.spaces.travel.folderId).not.toBe(state.spaces.travel.folderId);
  expect(after.documents[lease.id].spaceId).toBe('travel');
  await repaired();
});

test('a deleted custom Space folder is made again', async () => {
  const { t, work, state, repaired } = await drifted();
  t.drive.user.remove(state.spaces[work.id].folderId);
  await t.run();
  expect(t.calls().createFolder.map(([name]) => name).sort()).toEqual(['Badge', 'Notes', 'Work']);
  expect(t.calls().upload.map(([, name]) => name).sort()).toEqual(['Desk.md', 'details.json', 'front.jpg']);
  await repaired();
});

test('a Space folder renamed or moved in Drive is put back', async () => {
  const { t, work, state, repaired } = await drifted();
  t.drive.user.rename(state.spaces[work.id].folderId, 'Job');
  t.drive.user.move(state.spaces.home.folderId, state.spaces.travel.folderId);
  await t.run();
  expect(t.calls().rename).toEqual([[state.spaces[work.id].folderId, 'Work']]);
  expect(t.calls().move).toEqual([[state.spaces.home.folderId, expect.any(String)]]);
  expect(t.calls()).toMatchObject({ upload: [], replace: [], createFolder: [] });
  await repaired();
});

test('a trashed, deleted, renamed or moved Notes folder is put back', async () => {
  const { t, work, state, repaired } = await drifted();
  await t.drive.user.trash(state.spaces.travel.notesFolderId!);
  t.drive.user.rename(state.spaces[work.id].notesFolderId!, 'Jottings');
  await t.run();
  expect(t.calls().createFolder).toEqual([['Notes', state.spaces.travel.folderId]]);
  expect(t.calls().upload.map(([, name]) => name)).toEqual(['Visa checklist.md']);
  expect(t.calls().rename).toEqual([[state.spaces[work.id].notesFolderId, 'Notes']]);
  await repaired();

  const now = await t.mirror();
  t.drive.user.remove(now.spaces[work.id].notesFolderId!);
  t.drive.user.move(now.spaces.travel.notesFolderId!, null);
  await t.run();
  expect(t.calls().createFolder).toEqual([['Notes', now.spaces[work.id].folderId]]);
  expect(t.calls().upload.map(([, name]) => name)).toEqual(['Desk.md']);
  expect(t.calls().move).toEqual([[now.spaces.travel.notesFolderId, now.spaces.travel.folderId]]);
  await repaired();
});

test('a deleted top folder is rebuilt whole', async () => {
  const { t, repaired } = await drifted();
  const root = t.drive.findFolderId('Doc Keeper Backups');
  t.drive.user.remove(root);
  await t.run();
  expect(t.calls()).toMatchObject({ replace: [], rename: [], move: [], trash: [] });
  await repaired();
  await t.run();
  expect(t.calls()).toMatchObject({ upload: [], replace: [], rename: [], move: [], createFolder: [] });
});

test('a recorded image moved out of a document folder is recovered after that folder is deleted', async () => {
  const { t, passport, state, repaired } = await drifted();
  const doc = state.documents[passport.id];
  const front = doc.files.front!;
  t.drive.user.move(front.id, null);
  t.drive.user.remove(doc.folderId);

  await t.run();

  const rebuilt = (await t.mirror()).documents[passport.id];
  expect(t.drive.files.get(front.id)).toMatchObject({ parent: rebuilt.folderId, name: 'front.jpg' });
  await repaired();
});

test.each(['space', 'root'])('a recorded Notes folder is recovered after its %s folder is deleted', async (parent) => {
  const { t, work, state, repaired } = await drifted();
  const space = state.spaces[work.id];
  const notesFolder = space.notesFolderId!;
  t.drive.user.move(notesFolder, null);
  t.drive.user.remove(parent === 'space' ? space.folderId : t.drive.findFolderId('Doc Keeper Backups'));

  await t.run();

  const rebuilt = (await t.mirror()).spaces[work.id];
  expect(t.drive.folders.get(notesFolder)).toMatchObject({ parent: rebuilt.folderId, name: 'Notes' });
  await repaired();
});

test('a mirrored document in Recently deleted keeps its Drive copy through drift and loses it when erased', async () => {
  const { t, lease, state } = await drifted();
  await t.store.moveToRecentlyDeleted(lease.id);
  const app = await appData(t);
  const doc = state.documents[lease.id];
  const pdf = doc.files.pdf!;
  const details = doc.files.details!;
  const originalDetails = bytesOf(t, details.id);
  t.drive.user.rename(doc.folderId, 'Old lease');
  t.drive.user.move(pdf.id, null);
  t.drive.user.edit(pdf.id, utf8.encode('changed'));
  t.drive.user.remove(details.id);

  await t.run();

  const repaired = (await t.mirror()).documents[lease.id];
  expect(t.drive.folders.get(doc.folderId)).toMatchObject({ name: 'Lease' });
  expect(t.drive.files.get(pdf.id)).toMatchObject({ parent: doc.folderId, name: 'Lease.pdf' });
  expect(bytesOf(t, pdf.id)).toBe('%PDF-1.7 lease');
  expect(bytesOf(t, repaired.files.details!.id)).toBe(originalDetails);
  expect(await appData(t)).toEqual(app);

  await t.run();
  expect(t.calls()).toMatchObject({ upload: [], replace: [], rename: [], move: [], createFolder: [], trash: [] });

  await t.store.erase(lease.id);
  await t.run();
  expect(t.drive.folders.get(doc.folderId)).toMatchObject({ trashed: true });
});

test('a deleted custom Space is rebuilt in Drive while it holds a document in Recently deleted', async () => {
  const { t, work, badge, state } = await drifted();
  await t.store.moveToRecentlyDeleted(badge.id);
  await t.store.spaces.remove(work.id);
  const app = await appData(t);
  const originalDetails = bytesOf(t, state.documents[badge.id].files.details!.id);
  t.drive.user.remove(state.spaces[work.id].folderId);

  await t.run();

  const after = await t.mirror();
  const space = after.spaces[work.id];
  const document = after.documents[badge.id];
  expect(t.drive.folders.get(space.folderId)).toMatchObject({ name: 'Work' });
  expect(t.drive.folders.get(document.folderId)).toMatchObject({ parent: space.folderId, name: 'Badge' });
  expect(bytesOf(t, document.files.front!.id)).toBe('JPEG:badge');
  expect(bytesOf(t, document.files.details!.id)).toBe(originalDetails);
  expect(await appData(t)).toEqual(app);
});

test('an older mirror keeps its retained metadata when the custom Space is gone but details still exist', async () => {
  const { t, work, badge, state } = await drifted();
  delete state.spaces[work.id].customSpace;
  await t.setMirror(state);
  await t.store.moveToRecentlyDeleted(badge.id);
  await t.store.spaces.remove(work.id);
  const details = state.documents[badge.id].files.details!;
  const original = bytesOf(t, details.id);
  t.drive.user.rename(details.id, 'old.json');

  await t.run();

  expect(t.drive.files.get(details.id)).toMatchObject({ name: 'details.json' });
  expect(bytesOf(t, details.id)).toBe(original);
});

test('files and folders the user added are left alone', async () => {
  const { t, passport, state } = await drifted();
  const docFolder = state.documents[passport.id].folderId;
  const mine = t.drive.dropFile(docFolder, 'front.jpg', utf8.encode('my own'), true);
  const theirs = t.drive.dropFile(state.spaces.travel.folderId, 'Visa checklist', utf8.encode('x'), true);
  await t.run();
  expect(t.calls()).toEqual({ upload: [], replace: [], rename: [], move: [], trash: [], createFolder: [], remove: [] });
  expect(t.drive.dropped.get(mine)).toMatchObject({ name: 'front.jpg', parent: docFolder, trashed: false });
  expect(t.drive.dropped.get(theirs)).toMatchObject({ trashed: false });
});

test('a mirror recorded before md5s were kept takes Drive\'s md5s as they are, changing nothing', async () => {
  const { t, state } = await drifted();
  // As #181 saved it: no md5 on any file.
  const legacy = JSON.parse(JSON.stringify(state));
  for (const doc of Object.values(legacy.documents) as { files: Record<string, { md5?: string }> }[]) {
    for (const file of Object.values(doc.files)) delete file.md5;
  }
  for (const note of Object.values(legacy.notes) as { md5?: string }[]) delete note.md5;
  await t.setMirror(legacy);
  await t.run();
  expect(t.calls()).toEqual({ upload: [], replace: [], rename: [], move: [], trash: [], createFolder: [], remove: [] });
  expect(await t.mirror()).toEqual(state);
});

