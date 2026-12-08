import { createHash } from 'crypto';
import { DriveClient, DriveError, DriveFile } from '../src/backup/drive/driveApi';
import { AuthResult, GoogleAuth } from '../src/backup/drive/googleAuth';

// Drive reports an md5Checksum for every uploaded (binary) file.
const md5 = (bytes: Uint8Array) => createHash('md5').update(bytes).digest('hex');

// An in-memory Drive with only what this app's drive.file access would see.
// Folders can nest: each folder remembers its parent (null at root).
export function fakeDrive() {
  const folders = new Map<string, { name: string; parent: string | null; createdTime: string; trashed: boolean }>();
  const files = new Map<string, DriveFile & { parent: string | null; bytes: Uint8Array; trashed: boolean }>();
  // Files the user dropped into a folder through the Drive UI. With the drive.file
  // scope the app only sees them once they have been granted.
  const dropped = new Map<string, DriveFile & { parent: string | null; bytes: Uint8Array; trashed: boolean; granted: boolean }>();
  let next = 1;
  let created = 0;
  const failures: { upload?: DriveError; replace?: DriveError } = {};
  const client: DriveClient = {
    userEmail: jest.fn(async () => 'someone@example.com'),
    findFolder: jest.fn(async (name: string) => [...folders].find(([, f]) => f.name === name && !f.trashed)?.[0] ?? null),
    createFolder: jest.fn(async (name: string, parentId: string | null = null) => {
      const id = `folder${next++}`;
      folders.set(id, { name, parent: parentId, createdTime: new Date(created++).toISOString(), trashed: false });
      return id;
    }),
    rename: jest.fn(async (id: string, name: string) => {
      const target = folders.get(id) ?? files.get(id) ?? dropped.get(id);
      if (!target) throw new DriveError('not-found');
      target.name = name;
    }),
    move: jest.fn(async (id: string, parentId: string | null) => {
      const target = folders.get(id) ?? files.get(id) ?? dropped.get(id);
      if (!target) throw new DriveError('not-found');
      target.parent = parentId;
    }),
    folderExists: jest.fn(async (id: string) => folders.has(id) && !folders.get(id)!.trashed),
    fileInfo: jest.fn(async (id: string) => {
      const folder = folders.get(id);
      if (folder) return folder.trashed ? null : { id, name: folder.name, size: 0, createdTime: folder.createdTime, folder: true };
      const f = files.get(id) ?? grantedDropped().find((d) => d.id === id);
      return !f || f.trashed ? null : info(f);
    }),
    upload: jest.fn(async (folderId: string, name: string, bytes: Uint8Array) => {
      if (failures.upload) throw failures.upload;
      const id = `file${next++}`;
      files.set(id, { id, name, size: bytes.byteLength, createdTime: new Date(created++).toISOString(), parent: folderId, bytes, trashed: false, folder: false, md5Checksum: md5(bytes) });
      return id;
    }),
    replace: jest.fn(async (id: string, bytes: Uint8Array) => {
      if (failures.replace) throw failures.replace;
      const target = files.get(id) ?? dropped.get(id);
      if (!target) throw new DriveError('not-found');
      target.bytes = bytes;
      target.size = bytes.byteLength;
      target.md5Checksum = md5(bytes);
      return id;
    }),
    list: jest.fn(async (folderId: string) => visible(folderId).reverse()),
    download: jest.fn(async (id: string) => {
      const f = files.get(id) ?? grantedDropped().find((d) => d.id === id);
      if (!f || f.trashed) throw new DriveError('not-found');
      return f.bytes;
    }),
    trash: jest.fn(async (id: string) => trashItem(id)),
    remove: jest.fn(async (id: string) => { files.delete(id); folders.delete(id); dropped.delete(id); }),
    revoke: jest.fn(async () => {}),
  };
  function trashItem(id: string) {
    const target = folders.get(id) ?? files.get(id) ?? dropped.get(id);
    if (!target) throw new DriveError('not-found');
    target.trashed = true;
    if (folders.has(id)) {
      // Drive trashes a folder's whole subtree.
      const trashDescendants = (folderId: string) => {
        for (const [fid, f] of [...files.entries(), ...folders.entries(), ...dropped.entries()]) {
          if (f.parent === folderId && !f.trashed) {
            f.trashed = true;
            if (folders.has(fid)) trashDescendants(fid);
          }
        }
      };
      trashDescendants(id);
    }
  }
  const grantedDropped = () => [...dropped.values()].filter((d) => d.granted && !d.trashed);
  const info = ({ id, name, size, createdTime, folder, md5Checksum }: DriveFile): DriveFile =>
    ({ id, name, size, createdTime, folder, ...(md5Checksum !== undefined && { md5Checksum }) });
  const visible = (folderId: string): DriveFile[] => [
    ...files.values().filter((f) => !f.trashed && f.parent === folderId).map(info),
    ...grantedDropped().filter((f) => f.parent === folderId).map(info),
    ...folders.entries().filter(([, f]) => !f.trashed && f.parent === folderId).map(([id, f]) => ({
      id, name: f.name, size: 0, createdTime: f.createdTime, folder: true,
    })),
  ];
  // Simulates the user dropping a file into a folder through the Drive UI.
  // `granted` switches whether the app can see it (drive.file behaviour).
  const dropFile = (folderId: string, name: string, bytes: Uint8Array, granted = false) => {
    const id = `file${next++}`;
    dropped.set(id, { id, name, size: bytes.byteLength, createdTime: new Date(created++).toISOString(), parent: folderId, bytes, trashed: false, granted, folder: false });
    return id;
  };
  const grant = (id: string) => { const d = dropped.get(id); if (d) d.granted = true; };
  // What the user does to the app's files and folders in the Drive UI, without going through the
  // client (so the client's call counts stay the app's own).
  const target = (id: string) => {
    const found = folders.get(id) ?? files.get(id) ?? dropped.get(id);
    if (!found) throw new Error(`No Drive item ${id}`);
    return found;
  };
  const user = {
    edit: (id: string, bytes: Uint8Array) => {
      const f = files.get(id) ?? dropped.get(id);
      if (!f) throw new Error(`No Drive file ${id}`);
      Object.assign(f, { bytes, size: bytes.byteLength, md5Checksum: md5(bytes) });
    },
    rename: (id: string, name: string) => { target(id).name = name; },
    move: (id: string, parentId: string | null) => { target(id).parent = parentId; },
    trash: trashItem,
    // Deleted for good (emptied from the trash): Drive deletes a folder's whole subtree with it.
    remove: (id: string) => {
      target(id);
      for (const [childId, child] of [...files, ...folders, ...dropped]) if (child.parent === id) user.remove(childId);
      files.delete(id);
      folders.delete(id);
      dropped.delete(id);
    },
  };
  const findFolderId = (name: string) => {
    const found = [...folders].find(([, f]) => f.name === name && !f.trashed);
    if (!found) throw new Error(`No Drive folder ${name}`);
    return found[0];
  };
  return { client, folders, files, dropped, failures, user, findFolderId, inFolder: (id: string) => [
    ...files.values().filter((f) => !f.trashed && f.parent === id),
    ...grantedDropped().filter((f) => f.parent === id),
  ], grant, dropFile };
}

export function fakeAuth(results: AuthResult[] = []) {
  let wifi = true;
  const auth: GoogleAuth & { authorize: jest.Mock } = {
    isAvailable: () => true,
    isOnUnmeteredNetwork: () => wifi,
    authorize: jest.fn(async (_interactive: boolean): Promise<AuthResult> => results.shift() ?? { status: 'ok', accessToken: 'token' }),
    clearToken: jest.fn(async () => {}),
  };
  return { auth, setWifi: (value: boolean) => { wifi = value; } };
}

// Wraps a fake Drive client in the real client's token handling (createDriveClient): every call
// needs a token, the token is kept between calls, and a refused token (a 401) gets one retry with
// token(true). Tokens in `refused` behave as revoked: Drive answers 401 to them.
export function withTokens<T extends object>(client: T, token: (fresh: boolean) => Promise<string>, refused: Set<string>): T {
  let current: string | null = null;
  return Object.fromEntries(Object.entries(client).map(([name, fn]) => [name, async (...args: unknown[]) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!current || attempt > 0) current = await token(attempt > 0);
      if (!refused.has(current)) return (fn as (...a: unknown[]) => unknown)(...args);
    }
    throw new DriveError('auth');
  }])) as T;
}
