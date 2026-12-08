import { DriveClient, DriveError, DriveFile } from '../src/backup/drive/driveApi';
import { AuthResult, GoogleAuth } from '../src/backup/drive/googleAuth';

// An in-memory Drive with only what this app's drive.file access would see.
// Folders can nest: each folder remembers its parent (null at root).
export function fakeDrive() {
  const folders = new Map<string, { name: string; parent: string | null; trashed: boolean }>();
  const files = new Map<string, DriveFile & { parent: string | null; bytes: Uint8Array; trashed: boolean }>();
  // Files the user dropped into a folder through the Drive UI. With the drive.file
  // scope the app only sees them once they have been granted.
  const dropped = new Map<string, DriveFile & { parent: string | null; bytes: Uint8Array; trashed: boolean; granted: boolean }>();
  let next = 1;
  let created = 0;
  const failures: { upload?: DriveError } = {};
  const client: DriveClient = {
    userEmail: jest.fn(async () => 'someone@example.com'),
    findFolder: jest.fn(async (name: string) => [...folders].find(([, f]) => f.name === name && !f.trashed)?.[0] ?? null),
    createFolder: jest.fn(async (name: string, parentId: string | null = null) => {
      const id = `folder${next++}`;
      folders.set(id, { name, parent: parentId, trashed: false });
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
    upload: jest.fn(async (folderId: string, name: string, bytes: Uint8Array) => {
      if (failures.upload) throw failures.upload;
      const id = `file${next++}`;
      files.set(id, { id, name, size: bytes.byteLength, createdTime: new Date(created++).toISOString(), parent: folderId, bytes, trashed: false });
      return id;
    }),
    replace: jest.fn(async (id: string, bytes: Uint8Array) => {
      const target = files.get(id) ?? dropped.get(id);
      if (!target) throw new DriveError('not-found');
      target.bytes = bytes;
      target.size = bytes.byteLength;
      return id;
    }),
    list: jest.fn(async (folderId: string) => visible(folderId).reverse()),
    download: jest.fn(async (id: string) => {
      const f = files.get(id) ?? grantedDropped().find((d) => d.id === id);
      if (!f || f.trashed) throw new DriveError('not-found');
      return f.bytes;
    }),
    trash: jest.fn(async (id: string) => {
      const target = folders.get(id) ?? files.get(id) ?? dropped.get(id);
      if (!target) throw new DriveError('not-found');
      target.trashed = true;
    }),
    remove: jest.fn(async (id: string) => { files.delete(id); folders.delete(id); dropped.delete(id); }),
    revoke: jest.fn(async () => {}),
  };
  const grantedDropped = () => [...dropped.values()].filter((d) => d.granted && !d.trashed);
  const visible = (folderId: string) => [
    ...files.values(),
    ...grantedDropped(),
  ].filter((f) => !f.trashed && f.parent === folderId);
  // Simulates the user dropping a file into a folder through the Drive UI.
  // `granted` switches whether the app can see it (drive.file behaviour).
  const dropFile = (folderId: string, name: string, bytes: Uint8Array, granted = false) => {
    const id = `file${next++}`;
    dropped.set(id, { id, name, size: bytes.byteLength, createdTime: new Date(created++).toISOString(), parent: folderId, bytes, trashed: false, granted });
    return id;
  };
  const grant = (id: string) => { const d = dropped.get(id); if (d) d.granted = true; };
  return { client, folders, files, dropped, failures, inFolder: (id: string) => visible(id), grant, dropFile };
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
