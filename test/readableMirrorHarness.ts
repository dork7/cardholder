import { fields, image, images, makeStore } from './fixtures';
import { fakeAuth, fakeDrive } from './fakeDrive';
import { base64, utf8 } from '../src/crypto/bytes';
import { DAY_MS } from '../src/config';
import { createSettings } from '../src/storage/settings';
import { createDriveBackup, loadDriveBackup } from '../src/backup/drive/driveBackup';
import { DocumentDetails, MirrorState } from '../src/backup/drive/readableMirror';

// A readable-mode Drive backup over the fake Drive, for the mirror's service tests (#181, #182).

export const text = (bytes: Uint8Array) => utf8.decode(bytes);
export const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 lease'));

export async function setup() {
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
  // Saves a mirror state as an older version of the app would have (the key is driveBackup.ts's).
  const setMirror = async (state: MirrorState) => settings.set('driveBackup', JSON.stringify({ ...(await config())!, mirror: state }));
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
  const reading = ['list', 'fileInfo', 'folderExists', 'download'] as const;
  const reads = () => Object.fromEntries(reading.map((name) => [name, (drive.client[name] as jest.Mock).mock.calls]));
  const clear = () => [...changing, ...reading].forEach((name) => (drive.client[name] as jest.Mock).mockClear());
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
  return { ...made, drive, backup, enable, run, calls, reads, mirror, setMirror, recorded, advanceStore: made.advance };
}

export type Drive = ReturnType<typeof fakeDrive>;
export type Tree = { [name: string]: Tree | 'file' };

export function tree(drive: Drive, parent: string | null = null): Tree {
  const out: Tree = {};
  for (const [id, folder] of drive.folders) if (!folder.trashed && folder.parent === parent) out[`${folder.name}/`] = tree(drive, id);
  for (const file of drive.files.values()) if (!file.trashed && file.parent === parent) out[file.name] = 'file';
  return out;
}
export const top = (drive: Drive) => tree(drive)['Doc Keeper Backups/'] as Tree;
export const details = (drive: Drive, fileId: string) => JSON.parse(text(drive.files.get(fileId)!.bytes)) as DocumentDetails;

export async function library(t: Awaited<ReturnType<typeof setup>>) {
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

