import { fields, frontImage, image, images, makeStore } from '../../../../test/fixtures';
import { fakeAuth, fakeDrive } from '../../../../test/fakeDrive';
import { PdfDocument } from '../../../cards/types';
import { base64, utf8 } from '../../../crypto/bytes';
import { Note } from '../../../notes/noteStore';
import type { ProfileDetails } from '../../../profiles/profile';
import { createSettings } from '../../../storage/settings';
import { applySnapshot, findRestoreConflicts } from '../../backupService';
import { createDriveBackup, createDriveRestore } from '../driveBackup';
import { noteMarkdown } from '../readableMirror';
import { parseNoteMarkdown } from '../readableRestore';

const DAY = 86_400_000;
const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 lease'));
const profile: ProfileDetails = { dateOfBirth: '1990-05-04', bloodGroup: 'AB-', template: 'contact',
  conditions: ['Asthma'], allergies: [], medications: [], medicalNotes: '', mobile: '+971500000000', email: '',
  address: '', emergencyContacts: [], visibleFields: ['bloodGroup'] };

type Drive = ReturnType<typeof fakeDrive>;

// The phone that made the readable backup: a library of every kind of document, mirrored to Drive.
async function mirrored() {
  const source = await makeStore();
  const { store, notes } = source;
  const sara = await store.createPerson('Sara');
  const work = await store.spaces.save(null, 'Work', 'sage');
  const ideas = await store.spaces.save(null, 'Ideas', 'rose'); // notes only
  const passport = await store.create(fields({ name: 'Passport', tags: ['ID'], personId: sara.id }), images('passport', true));
  const lease = await store.create(fields({ name: 'Lease', spaceId: 'travel', tags: ['Home'] }),
    { ...images('cover'), pdf: { pdfBase64, pageCount: 2, coverPage: 1 } });
  const card = await store.create(fields({ name: 'Sara', personId: sara.id, profile, spaceId: 'family' }),
    { ...images('drawn'), profilePhoto: image('face', 1) });
  const badge = await store.create(fields({ name: 'Badge', spaceId: work.id }), images('badge'));
  await notes.save('note-a', { title: 'Visa checklist', body: 'Photos\nForms', spaceId: 'travel' });
  await notes.setTags('note-a', ['visa']);
  await notes.setDocument('note-a', lease.id);
  await notes.setPinned('note-a', true);
  await notes.save('note-b', { title: '', body: 'Untitled thought', spaceId: ideas.id });
  await notes.setReminder('note-b', 50 * DAY);

  const drive = fakeDrive();
  const { auth } = fakeAuth();
  const backup = createDriveBackup({
    store, notes, settings: createSettings(source.db), auth, notifyOverdue: jest.fn(async () => {}), schedule: jest.fn(async () => {}),
    connect: () => drive.client, secret: { get: async () => null, set: async () => {} }, now: () => 40 * DAY,
  });
  expect(await backup.enable({ frequency: 'daily', allowMobileData: true, mode: 'readable' })).toBe('enabled');
  return { source, drive, sara, work, ideas, passport, lease, card, badge };
}

const renderCover = jest.fn(async (pdf: PdfDocument) => ({ ...frontImage(`page-${pdf.coverPage}`, 0.7) }));

function restorer(drive: Drive) {
  const { auth } = fakeAuth();
  return createDriveRestore({ auth, connect: () => drive.client, renderCover, now: () => 41 * DAY });
}

async function read(drive: Drive) {
  const restore = restorer(drive);
  const tree = await restore.listReadable();
  if (!tree) throw new Error('No readable tree');
  return restore.readReadable(tree);
}

const text = (b64: string | null) => b64 === null ? null : utf8.decode(base64.decode(b64));

// The folder at a path of names under Drive's root.
function folderAt(drive: Drive, path: string[]) {
  let parent: string | null = null;
  for (const name of path) {
    const found = [...drive.folders].find(([, f]) => !f.trashed && f.parent === parent && f.name === name);
    if (!found) throw new Error(`No folder ${name}`);
    parent = found[0];
  }
  return parent!;
}
const fileIn = (drive: Drive, path: string[], name: string) =>
  [...drive.files.values()].find((f) => !f.trashed && f.parent === folderAt(drive, path) && f.name === name)!;

beforeEach(() => renderCover.mockClear());

test('the restore list finds the readable tree and counts its documents', async () => {
  const { drive } = await mirrored();
  const restore = restorer(drive);
  expect(await restore.listBackups()).toEqual([]);
  expect(await restore.listReadable()).toMatchObject({ documents: 4, notes: 2 });
});

test('no readable tree: an empty folder or only encrypted files', async () => {
  const drive = fakeDrive();
  expect(await restorer(drive).listReadable()).toBeNull();
  const folder = await drive.client.createFolder('Doc Keeper Backups');
  await drive.client.upload(folder, 'DocKeeper-a.cardholder', new Uint8Array([1]));
  await drive.client.createFolder('Personal', folder);
  expect(await restorer(drive).listReadable()).toBeNull();
});

test('mirror, then restore into an empty app: documents, notes, people, tags and Spaces all come back', async () => {
  const { source, drive, sara, work, ideas, passport, lease, card, badge } = await mirrored();
  const { snapshot, skipped } = await read(drive);
  expect(skipped).toEqual({ documents: [], notes: [] });

  const target = await makeStore();
  expect(await findRestoreConflicts(target.store, snapshot, target.notes)).toEqual([]);
  expect(await applySnapshot(target.store, snapshot, 'merge', target.notes))
    .toEqual({ added: 4, skipped: 0, notesAdded: 2, notesSkipped: 0 });
  const { store, notes } = target;

  expect(await store.listPeople()).toEqual([sara]);
  expect(await store.spaces.list()).toEqual(expect.arrayContaining([work, ideas]));
  const originals = await source.store.list();
  const restored = await store.list();
  for (const original of originals) {
    expect(restored.find((c) => c.id === original.id)).toEqual(original);
  }

  // Photo document: both sides; Drive has no thumbnail, so the front stands in.
  expect(text(await store.loadImage(passport.id, 'front'))).toBe('JPEG:passport');
  expect(text(await store.loadImage(passport.id, 'back'))).toBe('JPEG:passport-back');
  expect(text(await store.loadImage(passport.id, 'thumb'))).toBe('JPEG:passport');
  // PDF: the file comes back whole, and the cover page is drawn again for the front and thumbnail.
  expect(text(await store.loadPdf(lease.id))).toBe('%PDF-1.7 lease');
  expect(renderCover).toHaveBeenCalledWith({ pdfBase64, pageCount: 2, coverPage: 1 });
  expect(text(await store.loadImage(lease.id, 'front'))).toBe('JPEG:page-1');
  expect(text(await store.loadImage(lease.id, 'thumb'))).toBe('THUMB:page-1');
  // Profile: the drawn front and the photo.
  expect(text(await store.loadImage(card.id, 'front'))).toBe('JPEG:drawn');
  expect(text(await store.loadImage(card.id, 'profilePhoto'))).toBe('JPEG:face');
  expect(restored.find((c) => c.id === card.id)!.profile).toEqual(profile);
  expect(restored.find((c) => c.id === badge.id)!.spaceId).toBe(work.id);

  const restoredNotes = await notes.list();
  const strip = ({ updatedAt: _u, ...note }: Note) => note;
  expect(restoredNotes.map(strip).sort((a, b) => a.id.localeCompare(b.id)))
    .toEqual((await source.notes.list()).map(strip).sort((a, b) => a.id.localeCompare(b.id)));
  expect(restoredNotes.find((n) => n.id === 'note-b')).toMatchObject({ spaceId: ideas.id, reminderAt: 50 * DAY, title: '' });
  expect(restoredNotes.find((n) => n.id === 'note-a')).toMatchObject({ spaceId: 'travel', documentId: lease.id, pinned: true, tags: ['visa'] });
});

test('restoring over an app with the same items offers the same conflicts, merge and replace as a file', async () => {
  const { source, drive, passport } = await mirrored();
  const { snapshot } = await read(drive);
  // The same phone, with the passport renamed and a new document since the backup.
  await source.store.update(passport.id, { ...fields({ name: 'Old passport', tags: ['ID'] }), personId: passport.personId });
  const extra = await source.store.create(fields({ name: 'Since then' }), images('new'));

  const conflicts = await findRestoreConflicts(source.store, snapshot, source.notes);
  expect(conflicts).toEqual(expect.arrayContaining([
    { key: `document:${passport.id}`, kind: 'document', currentName: 'Old passport', backupName: 'Passport' },
    { key: 'note:note-a', kind: 'note', currentName: 'Visa checklist', backupName: 'Visa checklist' },
    expect.objectContaining({ kind: 'person', backupName: 'Sara' }),
  ]));
  expect(conflicts).toHaveLength(4 + 2 + 1);

  // Merge keeps every copy on the phone.
  expect(await applySnapshot(source.store, snapshot, 'merge', source.notes)).toEqual({ added: 0, skipped: 4, notesAdded: 0, notesSkipped: 2 });
  expect((await source.store.get(passport.id))!.name).toBe('Old passport');
  // Replacing one conflict takes the backup's copy of only that document.
  await applySnapshot(source.store, snapshot, new Set([`document:${passport.id}`]), source.notes);
  expect((await source.store.get(passport.id))!.name).toBe('Passport');

  // Replace: the phone becomes the backup; what was added since is gone.
  await applySnapshot(source.store, snapshot, 'replace', source.notes);
  expect((await source.store.list()).map((c) => c.id)).not.toContain(extra.id);
  expect(await source.store.list()).toHaveLength(4);
});

test('a broken details.json or a missing file skips that document; the rest restore', async () => {
  const { drive, passport, lease } = await mirrored();
  const root = 'Doc Keeper Backups';
  fileIn(drive, [root, 'Personal', 'Passport'], 'details.json').bytes = utf8.encode('{ not json');
  fileIn(drive, [root, 'Travel', 'Lease'], 'Lease.pdf').trashed = true;
  fileIn(drive, [root, 'Travel', 'Notes'], 'Visa checklist.md').bytes = utf8.encode('Just some text');
  const { snapshot, skipped } = await read(drive);
  expect(skipped).toEqual({ documents: expect.arrayContaining(['Passport', 'Lease']), notes: ['Visa checklist'] });
  expect(skipped.documents).toHaveLength(2);
  expect(snapshot.cards.map((entry) => entry.card.name).sort()).toEqual(['Badge', 'Sara']);
  expect(snapshot.cards.map((entry) => entry.card.id)).not.toContain(passport.id);
  expect(snapshot.cards.map((entry) => entry.card.id)).not.toContain(lease.id);
  expect(snapshot.notes!.map((note) => note.id)).toEqual(['note-b']);

  const target = await makeStore();
  expect(await applySnapshot(target.store, snapshot, 'merge', target.notes)).toMatchObject({ added: 2, notesAdded: 1 });
});

test('details.json that fails the backup checks, or a PDF that cannot be drawn, is skipped', async () => {
  const { drive } = await mirrored();
  const detailsFile = fileIn(drive, ['Doc Keeper Backups', 'Work', 'Badge'], 'details.json');
  const details = JSON.parse(utf8.decode(detailsFile.bytes));
  detailsFile.bytes = utf8.encode(JSON.stringify({ ...details, card: { ...details.card, id: '../escape' } }));
  renderCover.mockRejectedValueOnce(new Error('PDF rendering is not available in this build'));
  const { snapshot, skipped } = await read(drive);
  expect(skipped.documents.sort()).toEqual(['Badge', 'Lease']);
  expect(snapshot.cards).toHaveLength(2);
});

test('a note without a space line goes to the Space its folder names', async () => {
  const { drive, work } = await mirrored();
  // A note mirrored before the space line existed, in a built-in and a custom Space folder.
  const old = (note: Partial<Note> & { id: string }) => noteMarkdown({ title: note.id, body: 'b', pinned: false, tags: [],
    documentId: null, createdAt: 1, updatedAt: 2, ...note }, work).replace(/^space: .*\n/m, '');
  const homeNotes = await drive.client.createFolder('Notes', folderAt(drive, ['Doc Keeper Backups', 'Home']));
  await drive.client.upload(homeNotes, 'a.md', utf8.encode(old({ id: 'old-home' })));
  const workNotes = await drive.client.createFolder('Notes', folderAt(drive, ['Doc Keeper Backups', 'Work']));
  await drive.client.upload(workNotes, 'b.md', utf8.encode(old({ id: 'old-work' })));
  const stray = await drive.client.createFolder('Somewhere', folderAt(drive, ['Doc Keeper Backups']));
  const strayNotes = await drive.client.createFolder('Notes', stray);
  await drive.client.upload(strayNotes, 'c.md', utf8.encode(old({ id: 'old-stray' })));

  const { snapshot, skipped } = await read(drive);
  expect(skipped.notes).toEqual([]);
  const spaceOf = (id: string) => snapshot.notes!.find((note) => note.id === id)!.spaceId;
  expect(spaceOf('old-home')).toBe('home');
  expect(spaceOf('old-work')).toBe(work.id);
  expect(spaceOf('old-stray')).toBeUndefined(); // the default Space
});

describe('parseNoteMarkdown', () => {
  const base: Note = { id: 'n1', title: 'Visa checklist', body: 'Photos\n\n# Forms\n', pinned: true, tags: ['visa', 'travel'],
    documentId: 'card7', createdAt: Date.UTC(2026, 0, 2), updatedAt: Date.UTC(2026, 1, 3, 4, 5, 6, 7) };
  const custom = { id: `space_${'a'.repeat(32)}`, name: 'Ideas', color: 'rose' } as const;

  test.each<[string, Note]>([
    ['a titled note', base],
    ['an untitled note', { ...base, title: '', body: '# Not a heading\ntext' }],
    ['a title with spaces around it', { ...base, title: '  Spaced  ' }],
    ['an empty body', { ...base, body: '' }],
    ['a reminder and a draft', { ...base, reminderAt: Date.UTC(2027, 5, 1, 9), draft: true }],
    ['no document', { ...base, documentId: null, tags: [] }],
  ])('round-trips %s', (_, note) => {
    expect(parseNoteMarkdown(noteMarkdown(note, custom))).toEqual({ note, space: custom });
    expect(parseNoteMarkdown(noteMarkdown(note, { id: 'travel', name: 'Travel' }))).toEqual({ note, space: { id: 'travel', name: 'Travel' } });
  });

  test('reads Windows line endings and plain values typed in Drive', () => {
    const markdown = noteMarkdown(base, custom).replace('title: "Visa checklist"', 'title: Visa checklist').replace(/\n/g, '\r\n');
    expect(parseNoteMarkdown(markdown).note).toEqual(base);
  });

  test('a file without front matter is turned away', () => {
    expect(() => parseNoteMarkdown('# Visa\n\ntext')).toThrow();
    expect(() => parseNoteMarkdown('---\nid: "x"\n')).toThrow();
  });
});
