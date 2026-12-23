import { fields, image, images, makeStore } from '../../../../test/fixtures';
import { fakeAuth, fakeDrive } from '../../../../test/fakeDrive';
import { base64, utf8 } from '../../../crypto/bytes';
import { createSettings } from '../../../storage/settings';
import { strings } from '../../../strings';
import type { ProfileDetails } from '../../../profiles/profile';
import { parseSnapshot } from '../../backupFile';
import { buildSnapshot } from '../../backupService';
import { DriveError } from '../driveApi';
import { createDriveBackup, loadDriveBackup } from '../driveBackup';
import { DocumentDetails, entryFromDetails, safeName } from '../readableMirror';

const DAY = 86_400_000;
const text = (bytes: Uint8Array) => utf8.decode(bytes);
const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 lease'));

// Like the real client: every call needs a token first, so a closed account chooser stops it.
function withToken<T extends object>(client: T, token: (fresh: boolean) => Promise<string>): T {
  return Object.fromEntries(Object.entries(client).map(([name, fn]) =>
    [name, async (...args: unknown[]) => { await token(false); return (fn as (...a: unknown[]) => unknown)(...args); }])) as T;
}

async function setup() {
  const made = await makeStore();
  const settings = createSettings(made.db);
  const drive = fakeDrive();
  const { auth, setWifi } = fakeAuth();
  let secret: string | null = null;
  let now = 40 * DAY;
  const notifyOverdue = jest.fn(async () => {});
  const backup = createDriveBackup({
    store: made.store, notes: made.notes, settings, auth, notifyOverdue, schedule: jest.fn(async () => {}),
    connect: (token) => withToken(drive.client, token),
    secret: { get: async () => secret, set: async (value) => { secret = value; } },
    now: () => now,
  });
  const enable = () => backup.enable({ frequency: 'daily', allowMobileData: false, mode: 'readable' });
  return { ...made, backup, enable, drive, auth, setWifi, settings, notifyOverdue, secret: () => secret,
    advance: (days: number) => { now += days * DAY; }, config: () => loadDriveBackup(settings) };
}

type Drive = ReturnType<typeof fakeDrive>;
type Tree = { [name: string]: Tree | 'file' };

// The visible tree under Drive's root: folders end in '/', files are 'file'.
function tree(drive: Drive, parent: string | null = null): Tree {
  const out: Tree = {};
  for (const [id, folder] of drive.folders) if (!folder.trashed && folder.parent === parent) out[`${folder.name}/`] = tree(drive, id);
  for (const file of drive.files.values()) if (!file.trashed && file.parent === parent) out[file.name] = 'file';
  return out;
}

// The file at a path of names from Drive's root, e.g. ['Doc Keeper Backups', 'Travel', 'Lease', 'Lease.pdf'].
function fileAt(drive: Drive, path: string[]) {
  let parent: string | null = null;
  for (const name of path.slice(0, -1)) {
    const found = [...drive.folders].find(([, f]) => !f.trashed && f.parent === parent && f.name === name);
    if (!found) throw new Error(`No folder ${name}`);
    parent = found[0];
  }
  const file = [...drive.files.values()].find((f) => !f.trashed && f.parent === parent && f.name === path.at(-1));
  if (!file) throw new Error(`No file ${path.join('/')}`);
  return file;
}
const details = (drive: Drive, path: string[]) => JSON.parse(text(fileAt(drive, [...path, 'details.json']).bytes)) as DocumentDetails;

const profile: ProfileDetails = { dateOfBirth: '1990-05-04', bloodGroup: 'AB-', template: 'contact',
  conditions: ['Asthma'], allergies: [], medications: [], medicalNotes: '', mobile: '+971500000000', email: '',
  address: '', emergencyContacts: [], visibleFields: ['bloodGroup'] };

async function library(t: Awaited<ReturnType<typeof setup>>) {
  const { store, notes } = t;
  const sara = await store.createPerson('Sara');
  const work = await store.spaces.save(null, 'Work', 'sage');
  const passport = await store.create(fields({ name: 'Passport', tags: ['ID'], personId: sara.id }), images('passport', true));
  const lease = await store.create(fields({ name: 'Lease', spaceId: 'travel' }),
    { ...images('cover'), pdf: { pdfBase64, pageCount: 2, coverPage: 0 } });
  const card = await store.create(fields({ name: 'Sara', personId: sara.id, profile, spaceId: 'family' }),
    { ...images('drawn'), profilePhoto: image('face', 1) });
  const badge = await store.create(fields({ name: 'Badge', spaceId: work.id }), images('badge'));
  await notes.save('note-a', { title: 'Visa checklist', body: 'Photos\nForms', spaceId: 'travel' });
  await notes.setTags('note-a', ['visa']);
  await notes.setDocument('note-a', lease.id);
  return { sara, work, passport, lease, card, badge };
}

test('enabling readable mode needs no passphrase and builds the tree for every kind of document', async () => {
  const t = await setup();
  await library(t);
  expect(await t.enable()).toBe('enabled');
  expect(t.secret()).toBeNull();
  expect(tree(t.drive)).toEqual({
    'Doc Keeper Backups/': {
      'Personal/': { 'Passport/': { 'front.jpg': 'file', 'back.jpg': 'file', 'details.json': 'file' } },
      'Family/': { 'Sara/': { 'front.jpg': 'file', 'photo.jpg': 'file', 'details.json': 'file' } },
      'Home/': {},
      'Travel/': {
        'Lease/': { 'Lease.pdf': 'file', 'details.json': 'file' },
        'Notes/': { 'Visa checklist.md': 'file' },
      },
      'Work/': { 'Badge/': { 'front.jpg': 'file', 'details.json': 'file' } },
    },
  });
  const config = (await t.config())!;
  expect(config).toMatchObject({ mode: 'readable', files: [], problem: null, lastRun: 40 * DAY });
  expect(await t.settings.getNumber('lastExportAt')).toBe(40 * DAY);
});

test('files hold the document bytes, and details.json holds the record without them', async () => {
  const t = await setup();
  const { passport, sara } = await library(t);
  await t.enable();
  const root = ['Doc Keeper Backups'];
  expect(text(fileAt(t.drive, [...root, 'Personal', 'Passport', 'front.jpg']).bytes)).toBe('JPEG:passport');
  expect(text(fileAt(t.drive, [...root, 'Personal', 'Passport', 'back.jpg']).bytes)).toBe('JPEG:passport-back');
  expect(text(fileAt(t.drive, [...root, 'Travel', 'Lease', 'Lease.pdf']).bytes)).toBe('%PDF-1.7 lease');
  expect(text(fileAt(t.drive, [...root, 'Family', 'Sara', 'front.jpg']).bytes)).toBe('JPEG:drawn');
  expect(text(fileAt(t.drive, [...root, 'Family', 'Sara', 'photo.jpg']).bytes)).toBe('JPEG:face');

  const record = details(t.drive, [...root, 'Personal', 'Passport']);
  expect(record.card).toMatchObject({ id: passport.id, name: 'Passport', tags: ['ID'], personId: sara.id });
  expect(record.files).toEqual({ front: 'front.jpg', back: 'back.jpg' });
  expect(record.person).toEqual(sara);
  expect(record.space).toEqual({ id: 'personal', name: 'Personal' });
  expect(details(t.drive, [...root, 'Travel', 'Lease']).files).toEqual({ pdf: 'Lease.pdf' });
  expect(details(t.drive, [...root, 'Family', 'Sara']).card.profile).toEqual(profile);
  expect(details(t.drive, [...root, 'Work', 'Badge']).space).toMatchObject({ name: 'Work', color: 'sage' });
  for (const file of t.drive.files.values()) {
    if (file.name.endsWith('.json')) expect(text(file.bytes)).not.toMatch(/Base64|SlBFRz/);
  }
});

test('details.json and the files rebuild the backup parser\'s record', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  const snapshot = await buildSnapshot(t.store, 0, t.notes);
  const root = ['Doc Keeper Backups'];
  for (const path of [['Personal', 'Passport'], ['Travel', 'Lease'], ['Family', 'Sara'], ['Work', 'Badge']]) {
    const folder = [...root, ...path];
    const record = details(t.drive, folder);
    const original = snapshot.cards.find((entry) => entry.card.id === record.card.id)!;
    const read = (role: keyof DocumentDetails['files']) =>
      record.files[role] ? base64.encode(fileAt(t.drive, [...folder, record.files[role]!]).bytes) : undefined;
    // A PDF's cover picture isn't in Drive: restore renders it again.
    const entry = entryFromDetails(record, { front: read('front') ?? original.images.front.jpegBase64,
      back: read('back'), pdf: read('pdf'), profilePhoto: read('profilePhoto') });
    const parse = (card: unknown) => parseSnapshot({ formatVersion: 1, exportedAt: 0, cards: [card],
      people: record.person ? [record.person] : [], spaces: 'color' in record.space ? [record.space] : [] }).cards[0];
    // Drive has no thumbnails: the front picture stands in.
    expect(parse(entry)).toEqual(parse({ ...original,
      images: { ...original.images, front: { ...original.images.front, thumbJpegBase64: original.images.front.jpegBase64 } } }));
  }
});

test('notes are Markdown with front matter; an untitled note uses the app\'s word', async () => {
  const t = await setup();
  const { lease } = await library(t);
  await t.notes.save('note-b', { title: '', body: 'Call the embassy', spaceId: 'travel' });
  await t.notes.save('note-c', { title: '  ', body: 'Second untitled', spaceId: 'travel' });
  await t.enable();
  const note = (await t.notes.get('note-a'))!;
  expect(text(fileAt(t.drive, ['Doc Keeper Backups', 'Travel', 'Notes', 'Visa checklist.md']).bytes)).toBe([
    '---',
    'id: "note-a"',
    'title: "Visa checklist"',
    'tags: ["visa"]',
    `documentId: "${lease.id}"`,
    'pinned: false',
    'space: {"id":"travel","name":"Travel"}',
    `createdAt: "${new Date(note.createdAt).toISOString()}"`,
    `updatedAt: "${new Date(note.updatedAt).toISOString()}"`,
    '---',
    '',
    '# Visa checklist',
    '',
    'Photos\nForms',
    '',
  ].join('\n'));
  const untitled = text(fileAt(t.drive, ['Doc Keeper Backups', 'Travel', 'Notes', `${strings.notes.untitled}.md`]).bytes);
  expect(untitled).toMatch(/title: ""\n/);
  expect(untitled.endsWith('---\n\nCall the embassy\n')).toBe(true);
  expect(fileAt(t.drive, ['Doc Keeper Backups', 'Travel', 'Notes', `${strings.notes.untitled} (2).md`])).toBeTruthy();
});

test('same-name documents get suffixes in created order, and unsafe characters are replaced', async () => {
  const t = await setup();
  const first = await t.store.create(fields({ name: 'Passport' }), images('one'));
  await t.store.create(fields({ name: 'passport' }), images('two'));
  await t.store.create(fields({ name: 'Passport' }), images('three'));
  await t.store.create(fields({ name: 'Notes' }), images('notes'));
  await t.store.create(fields({ name: 'Bank: Card/Old\\One' }), images('bank'));
  await t.store.create(fields({ name: '', tags: [] }), images('nameless'));
  await t.enable();
  expect(Object.keys(tree(t.drive)['Doc Keeper Backups/'] as Tree)).toContain('Personal/');
  const personal = (tree(t.drive)['Doc Keeper Backups/'] as Tree)['Personal/'] as Tree;
  expect(Object.keys(personal).sort()).toEqual(
    ['Bank- Card-Old-One/', 'Document/', 'Notes (2)/', 'Passport (3)/', 'Passport/', 'passport (2)/'].sort());
  expect(details(t.drive, ['Doc Keeper Backups', 'Personal', 'Passport']).card.id).toBe(first.id);
  expect(details(t.drive, ['Doc Keeper Backups', 'Personal', 'passport (2)']).card.name).toBe('passport');
});

test('safe names replace unsafe characters, trim and keep to the limit', () => {
  expect(safeName(' a/b\\c:d\u0007e ', 60, 'x')).toBe('a-b-c-d-e');
  expect(safeName('  ', 60, 'Untitled')).toBe('Untitled');
  expect(safeName('..', 60, 'Untitled')).toBe('Untitled');
  expect(safeName('abcdefgh', 5, 'x')).toBe('abcde');
});

test('later runs replace the recorded files instead of adding new ones', async () => {
  const t = await setup();
  const { passport } = await library(t);
  await t.enable();
  const before = new Set(t.drive.files.keys());
  const folders = t.drive.folders.size;
  const id = fileAt(t.drive, ['Doc Keeper Backups', 'Personal', 'Passport', 'front.jpg']).id;
  await t.store.update(passport.id, fields({ name: 'Passport', tags: ['ID', 'Travel'], personId: passport.personId }),
    { front: { ...image('new-front'), thumbJpegBase64: image('t').jpegBase64 } });
  t.advance(1);
  expect(await t.backup.run()).toBe('done');
  expect(new Set(t.drive.files.keys())).toEqual(before);
  expect(t.drive.folders.size).toBe(folders);
  expect(text(t.drive.files.get(id)!.bytes)).toBe('JPEG:new-front');
  expect(details(t.drive, ['Doc Keeper Backups', 'Personal', 'Passport']).card.tags).toEqual(['ID', 'Travel']);
  expect(await t.backup.runNow()).toBe('done');
  expect(new Set(t.drive.files.keys())).toEqual(before);
});

test('waits for Wi-Fi unless mobile data is allowed, and warns once when overdue', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  const count = t.drive.files.size;
  t.setWifi(false);
  t.advance(1);
  expect(await t.backup.run()).toBe('waiting-for-wifi');
  t.advance(7);
  expect(await t.backup.run()).toBe('waiting-for-wifi');
  expect(await t.backup.run()).toBe('waiting-for-wifi');
  expect(t.notifyOverdue).toHaveBeenCalledTimes(1);
  expect(t.notifyOverdue).toHaveBeenCalledWith('waiting-for-wifi');
  await t.backup.setAllowMobileData(true);
  expect(await t.backup.run()).toBe('done');
  expect(t.drive.files.size).toBe(count);
});

test('problems are recorded with what to do, and the warning resets after a success', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  // A run replaces only what changed (#181), so each run below has a note edit to replace.
  let edits = 0;
  const edit = () => t.notes.save('note-a', { title: 'Visa checklist', body: `Edit ${++edits}`, spaceId: 'travel' });
  await edit();
  t.advance(1);
  t.drive.failures.replace = new DriveError('auth');
  expect(await t.backup.run()).toBe('failed');
  expect((await t.config())!.problem).toBe('reconnect');
  t.drive.failures.replace = new DriveError('quota');
  expect(await t.backup.runNow()).toBe('failed');
  expect((await t.config())!.problem).toBe('full');
  expect(t.notifyOverdue).not.toHaveBeenCalled();
  t.advance(7);
  t.drive.failures.replace = new DriveError('network');
  expect(await t.backup.run()).toBe('failed');
  expect(t.notifyOverdue).toHaveBeenCalledWith('failed');
  delete t.drive.failures.replace;
  expect(await t.backup.run()).toBe('done');
  expect(await t.config()).toMatchObject({ problem: null, warnedAt: null });
});

test('a run that fails partway keeps the ids it made, so the next run does not duplicate them', async () => {
  const t = await setup();
  await library(t);
  await t.enable();
  await t.store.create(fields({ name: 'Visa', spaceId: 'travel' }), images('visa'));
  await t.store.create(fields({ name: 'Ticket', spaceId: 'travel' }), images('ticket'));
  let uploads = 0;
  const upload = t.drive.client.upload as jest.Mock;
  const real = upload.getMockImplementation()!;
  upload.mockImplementation(async (...args: Parameters<typeof real>) => {
    if (++uploads === 3) throw new DriveError('network');
    return real(...args);
  });
  t.advance(1);
  expect(await t.backup.run()).toBe('failed');
  upload.mockImplementation(real);
  expect(await t.backup.run()).toBe('done');
  const travel = (tree(t.drive)['Doc Keeper Backups/'] as Tree)['Travel/'] as Tree;
  expect(Object.keys(travel).sort()).toEqual(['Lease/', 'Notes/', 'Ticket/', 'Visa/']);
  expect(travel['Visa/']).toEqual({ 'front.jpg': 'file', 'details.json': 'file' });
});

test('closing the account chooser leaves readable backup off and Drive untouched', async () => {
  const t = await setup();
  t.auth.authorize.mockResolvedValueOnce({ status: 'cancelled' });
  expect(await t.enable()).toBe('cancelled');
  expect(t.drive.folders.size).toBe(0);
  expect(await t.config()).toBeNull();
});

test('encrypted setup still needs its passphrase', async () => {
  const t = await setup();
  await expect(t.backup.enable({ frequency: 'daily', allowMobileData: false, passphrase: 'short' })).rejects.toThrow(/too short/);
});
