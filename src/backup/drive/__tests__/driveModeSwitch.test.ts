import { fields, images, makeStore } from '../../../../test/fixtures';
import { fakeAuth, fakeDrive } from '../../../../test/fakeDrive';
import { createSettings } from '../../../storage/settings';
import { decodeBackup } from '../../backupFile';
import { DriveError } from '../driveApi';
import { createDriveBackup, loadDriveBackup } from '../driveBackup';

// Switching Drive backup between the encrypted file and the readable folders (#184), and turning
// off readable backup. Each switch leaves exactly one kind of backup in Drive; a failed one leaves
// the old mode and its files as they were.

const DAY = 86_400_000;
const PASS = 'correct horse battery';
const NEW_PASS = 'another long passphrase';

type Drive = ReturnType<typeof fakeDrive>;
type Tree = { [name: string]: Tree | 'file' };
type Method = keyof Drive['client'];

// The visible tree under Drive's root: folders end in '/', files are 'file'.
function tree(drive: Drive, parent: string | null = null): Tree {
  const out: Tree = {};
  for (const [id, folder] of drive.folders) if (!folder.trashed && folder.parent === parent) out[`${folder.name}/`] = tree(drive, id);
  for (const file of drive.files.values()) if (!file.trashed && file.parent === parent) out[file.name] = 'file';
  return out;
}
const top = (drive: Drive) => (tree(drive)['Doc Keeper Backups/'] ?? {}) as Tree;
const cardholderFiles = (drive: Drive) => Object.keys(top(drive)).filter((name) => name.endsWith('.cardholder'));
const spaceFolders = (drive: Drive) => Object.keys(top(drive)).filter((name) => name.endsWith('/')).sort();
const SPACES = ['Family/', 'Home/', 'Others/', 'Personal/', 'Travel/'];

async function setup() {
  const made = await makeStore();
  await made.store.create(fields({ name: 'Passport' }), images('passport'));
  await made.notes.save('note-a', { title: 'Visa checklist', body: 'Photos', spaceId: 'travel' });
  const settings = createSettings(made.db);
  const drive = fakeDrive();
  const { auth } = fakeAuth();
  let secret: string | null = null;
  let failSecret = false;
  let now = 40 * DAY;
  // Drive calls that fail: method -> how many more calls succeed first.
  const breaks = new Map<Method, number>();
  const breakAfter = (method: Method, calls: number) => breaks.set(method, calls);
  const connect = () => Object.fromEntries(Object.entries(drive.client).map(([name, fn]) => [name, async (...args: unknown[]) => {
    const left = breaks.get(name as Method);
    if (left !== undefined) {
      if (left === 0) throw new DriveError('network');
      breaks.set(name as Method, left - 1);
    }
    return (fn as (...a: unknown[]) => unknown)(...args);
  }])) as unknown as Drive['client'];
  const schedule = jest.fn(async () => {});
  let failSave = false;
  const saving = { ...settings, set: async (...args: Parameters<typeof settings.set>) => {
    if (failSave) throw new Error('disk full');
    return settings.set(...args);
  } };
  const backup = createDriveBackup({
    ...made, settings: saving, auth, schedule, notifyOverdue: jest.fn(async () => {}),
    connect,
    secret: {
      get: async () => secret,
      set: async (value) => {
        if (failSecret) throw new Error('keystore');
        secret = value;
      },
    },
    now: () => now,
  });
  const base = { frequency: 'daily' as const, allowMobileData: false };
  return {
    ...made, backup, drive, settings, breakAfter, schedule,
    healDrive: () => breaks.clear(),
    failSecret: (fail: boolean) => { failSecret = fail; },
    failSave: (fail: boolean) => { failSave = fail; },
    enableEncrypted: () => backup.enable({ ...base, passphrase: PASS }),
    enableReadable: () => backup.enable({ ...base, mode: 'readable' }),
    secret: () => secret,
    advance: (days: number) => { now += days * DAY; },
    config: async () => (await loadDriveBackup(settings))!,
  };
}

describe('encrypted to readable', () => {
  test('builds the full tree, then deletes the recorded encrypted files and forgets the passphrase', async () => {
    const t = await setup();
    await t.enableEncrypted();
    t.advance(1);
    await t.backup.runNow();
    const folderId = (await t.config()).folderId;
    const own = await t.drive.client.upload(folderId, 'by-hand.cardholder', new Uint8Array([1]));
    t.advance(1);

    expect(await t.backup.switchMode({ mode: 'readable' })).toBe('switched');

    expect(spaceFolders(t.drive)).toEqual(SPACES);
    expect(top(t.drive)['Others/']).toEqual({ 'Passport/': { 'front.jpg': 'file', 'details.json': 'file' } });
    expect(top(t.drive)['Travel/']).toEqual({ 'Notes/': { 'Visa checklist.md': 'file' } });
    // Only the file the app didn't record is left of the encrypted kind.
    expect(cardholderFiles(t.drive)).toEqual(['by-hand.cardholder']);
    expect(t.drive.files.has(own)).toBe(true);
    const config = await t.config();
    expect(config).toMatchObject({ mode: 'readable', files: [], folderId, lastRun: 42 * DAY, problem: null });
    expect(Object.keys(config.mirror!.spaces)).toHaveLength(5);
    expect(t.secret()).toBeNull();
    expect(await t.settings.getNumber('lastExportAt')).toBe(42 * DAY);
  });

  test('a run after the switch updates the tree and makes no encrypted file', async () => {
    const t = await setup();
    await t.enableEncrypted();
    await t.backup.switchMode({ mode: 'readable' });
    await t.store.create(fields({ name: 'Visa' }), images('visa'));
    t.advance(1);
    expect(await t.backup.run()).toBe('done');
    expect(Object.keys(top(t.drive)['Others/'] as Tree).sort()).toEqual(['Passport/', 'Visa/']);
    expect(cardholderFiles(t.drive)).toEqual([]);
  });

  test('a failure while building the tree keeps encrypted mode, its files and passphrase, and trashes what it made', async () => {
    const t = await setup();
    await t.enableEncrypted();
    const before = await t.config();
    t.breakAfter('upload', 1); // the first file goes up, the second fails

    await expect(t.backup.switchMode({ mode: 'readable' })).rejects.toThrow();

    expect(await t.config()).toEqual(before);
    expect(t.secret()).toBe(PASS);
    expect(top(t.drive)).toEqual({ [cardholderFiles(t.drive)[0]]: 'file' });
    expect(cardholderFiles(t.drive)).toHaveLength(1);
    t.healDrive();
    t.advance(1);
    expect(await t.backup.run()).toBe('done');
    expect(cardholderFiles(t.drive)).toHaveLength(2);
  });

  test('a failure saving the switch trashes the new tree and keeps encrypted mode', async () => {
    const t = await setup();
    await t.enableEncrypted();
    const before = await t.config();
    t.failSave(true);
    await expect(t.backup.switchMode({ mode: 'readable' })).rejects.toThrow(/disk full/);
    t.failSave(false);
    expect(await t.config()).toEqual(before);
    expect(t.secret()).toBe(PASS);
    expect(spaceFolders(t.drive)).toEqual([]);
    expect(cardholderFiles(t.drive)).toHaveLength(1);
  });

  test('if an encrypted file cannot be deleted after the switch, the next run deletes it', async () => {
    const t = await setup();
    await t.enableEncrypted();
    t.breakAfter('remove', 0);
    expect(await t.backup.switchMode({ mode: 'readable' })).toBe('switched');
    expect((await t.config()).mode).toBe('readable');
    expect(t.secret()).toBeNull();
    expect(cardholderFiles(t.drive)).toHaveLength(1);
    expect((await t.config()).files).toHaveLength(1);

    t.healDrive();
    t.advance(1);
    expect(await t.backup.run()).toBe('done');
    expect(cardholderFiles(t.drive)).toEqual([]);
    expect((await t.config()).files).toEqual([]);
  });
});

describe('readable to encrypted', () => {
  test('uploads the encrypted file, then trashes the recorded tree and keeps the top folder', async () => {
    const t = await setup();
    await t.enableReadable();
    const folderId = (await t.config()).folderId;
    const own = await t.drive.client.createFolder('Mine', folderId);
    t.advance(1);

    expect(await t.backup.switchMode({ mode: 'encrypted', passphrase: NEW_PASS })).toBe('switched');

    expect(spaceFolders(t.drive)).toEqual(['Mine/']); // a folder the app didn't record stays
    expect(t.drive.folders.get(own)!.trashed).toBe(false);
    expect(t.drive.folders.get(folderId)!.trashed).toBe(false);
    const [name] = cardholderFiles(t.drive);
    const file = [...t.drive.files.values()].find((f) => f.name === name)!;
    expect((await decodeBackup(file.bytes, NEW_PASS)).cards[0].card.name).toBe('Passport');
    const config = await t.config();
    expect(config).toMatchObject({ mode: 'encrypted', files: [file.id], folderId, lastRun: 41 * DAY, problem: null });
    expect(config.mirror).toBeUndefined();
    expect(t.secret()).toBe(NEW_PASS);
    // The trash is used, never a permanent delete.
    expect(t.drive.client.remove).not.toHaveBeenCalled();
  });

  test('a short passphrase is refused before Drive is touched', async () => {
    const t = await setup();
    await t.enableReadable();
    const before = await t.config();
    jest.clearAllMocks();
    await expect(t.backup.switchMode({ mode: 'encrypted', passphrase: 'short' })).rejects.toThrow(/too short/);
    expect(t.drive.client.upload).not.toHaveBeenCalled();
    expect(await t.config()).toEqual(before);
  });

  test('a failed upload keeps readable mode and its tree', async () => {
    const t = await setup();
    await t.enableReadable();
    const before = await t.config();
    const shape = tree(t.drive);
    t.breakAfter('upload', 0);

    await expect(t.backup.switchMode({ mode: 'encrypted', passphrase: NEW_PASS })).rejects.toThrow();

    expect(await t.config()).toEqual(before);
    expect(tree(t.drive)).toEqual(shape);
    expect(t.secret()).toBeNull();
  });

  test('a failure after the upload removes the uploaded file and keeps readable mode', async () => {
    const t = await setup();
    await t.enableReadable();
    const before = await t.config();
    const shape = tree(t.drive);
    t.failSecret(true);

    await expect(t.backup.switchMode({ mode: 'encrypted', passphrase: NEW_PASS })).rejects.toThrow();

    expect(await t.config()).toEqual(before);
    expect(tree(t.drive)).toEqual(shape);
    expect(cardholderFiles(t.drive)).toEqual([]);
  });

  test('if the tree cannot be trashed after the switch, the next run trashes it', async () => {
    const t = await setup();
    await t.enableReadable();
    t.breakAfter('trash', 1);
    expect(await t.backup.switchMode({ mode: 'encrypted', passphrase: NEW_PASS })).toBe('switched');
    expect((await t.config()).mode).toBe('encrypted');
    expect(spaceFolders(t.drive)).toHaveLength(4);

    t.healDrive();
    t.advance(1);
    expect(await t.backup.run()).toBe('done');
    expect(spaceFolders(t.drive)).toEqual([]);
    expect((await t.config()).mirror).toBeUndefined();
    expect(cardholderFiles(t.drive)).toHaveLength(2);
  });
});

test('switching to the mode already in use, or with backup off, is refused', async () => {
  const t = await setup();
  await expect(t.backup.switchMode({ mode: 'readable' })).rejects.toThrow(/off/);
  await t.enableReadable();
  await expect(t.backup.switchMode({ mode: 'readable' })).rejects.toThrow(/already/);
});

test('a switch waits for a run in progress', async () => {
  const t = await setup();
  await t.enableEncrypted();
  t.advance(1);
  const order: string[] = [];
  const running = t.backup.runNow().then((result) => order.push(`run:${result}`));
  const switching = t.backup.switchMode({ mode: 'readable' }).then((result) => order.push(`switch:${result}`));
  await Promise.all([running, switching]);
  expect(order).toEqual(['run:done', 'switch:switched']);
  expect(cardholderFiles(t.drive)).toEqual([]);
});

describe('turning off readable backup', () => {
  test('keep leaves the whole tree', async () => {
    const t = await setup();
    await t.enableReadable();
    const shape = tree(t.drive);
    await t.backup.disable(false);
    expect(tree(t.drive)).toEqual(shape);
    expect(await loadDriveBackup(t.settings)).toBeNull();
    expect(t.drive.client.revoke).toHaveBeenCalled();
  });

  test('remove trashes the recorded tree, then the top folder once it is empty', async () => {
    const t = await setup();
    await t.enableReadable();
    const folderId = (await t.config()).folderId;
    await t.backup.disable(true);
    expect(tree(t.drive)).toEqual({});
    expect(t.drive.folders.get(folderId)!.trashed).toBe(true);
    expect(t.drive.client.remove).not.toHaveBeenCalled();
    expect(await loadDriveBackup(t.settings)).toBeNull();
  });

  test('remove leaves the top folder when it holds something the app did not record', async () => {
    const t = await setup();
    await t.enableReadable();
    const folderId = (await t.config()).folderId;
    await t.drive.client.upload(folderId, 'mine.pdf', new Uint8Array([1]));
    await t.backup.disable(true);
    expect(tree(t.drive)).toEqual({ 'Doc Keeper Backups/': { 'mine.pdf': 'file' } });
  });

  test('remove also trashes a Space folder Drive no longer has without failing', async () => {
    const t = await setup();
    await t.enableReadable();
    const { spaces } = (await t.config()).mirror!;
    await t.drive.client.remove(spaces.home.folderId);
    await t.backup.disable(true);
    expect(tree(t.drive)).toEqual({});
  });
});
