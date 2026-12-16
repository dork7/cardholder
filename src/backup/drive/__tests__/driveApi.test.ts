import { createDriveClient, DriveError } from '../driveApi';

const API = 'https://www.googleapis.com/drive/v3';
type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
const res = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  ({ status, ok: status >= 200 && status < 300, headers: { get: (k: string) => headers[k] ?? null },
    json: async () => body } as unknown as Response);

function client(handler: Handler, chunkSize = 4) {
  const calls: { url: string; init: RequestInit }[] = [];
  const token = jest.fn(async (fresh: boolean) => (fresh ? 'fresh' : 'stale'));
  const drive = createDriveClient({
    fetch: async (url, init = {}) => { calls.push({ url, init }); return handler(url, init); },
    download: async () => new Uint8Array([9]),
    token, chunkSize,
  });
  return { drive, calls, token };
}
const header = (init: RequestInit, name: string) => (init.headers as Record<string, string>)[name];

test('a resumable upload sends the file in chunks and returns its id', async () => {
  const received: number[] = [];
  const { drive, calls } = client((url, init) => {
    if (url.includes('uploadType=resumable')) return res(200, {}, { Location: 'https://session' });
    const body = init.body as Uint8Array;
    received.push(...body);
    const end = received.length - 1;
    return received.length < 10 ? res(308, undefined, { Range: `bytes=0-${end}` }) : res(200, { id: 'new-file' });
  });
  const bytes = Uint8Array.from({ length: 10 }, (_, i) => i);
  expect(await drive.upload('folder', 'a.cardholder', bytes)).toBe('new-file');
  expect(received).toEqual([...bytes]);
  expect(JSON.parse(calls[0].init.body as string)).toEqual({ name: 'a.cardholder', parents: ['folder'], mimeType: 'application/octet-stream' });
  expect(calls.slice(1).map((c) => header(c.init, 'Content-Range'))).toEqual(['bytes 0-3/10', 'bytes 4-7/10', 'bytes 8-9/10']);
  expect(header(calls[1].init, 'Authorization')).toBe('Bearer stale');
});

test('a dropped connection resumes from the last byte Drive acknowledged', async () => {
  let dropped = false;
  const { drive, calls } = client((url, init) => {
    if (url.includes('uploadType=resumable')) return res(200, {}, { Location: 'https://session' });
    const range = header(init, 'Content-Range');
    if (range === 'bytes */8') return res(308, undefined, { Range: 'bytes=0-1' }); // only 2 bytes arrived
    if (range === 'bytes 4-7/8' && !dropped) { dropped = true; throw new TypeError('Network request failed'); }
    if (range === 'bytes 0-3/8') return res(308, undefined, { Range: 'bytes=0-3' });
    if (range === 'bytes 2-5/8') return res(308, undefined, { Range: 'bytes=0-5' });
    return res(201, { id: 'done' });
  });
  expect(await drive.upload('folder', 'a', new Uint8Array(8))).toBe('done');
  expect(calls.map((c) => header(c.init, 'Content-Range')).filter(Boolean))
    .toEqual(['bytes 0-3/8', 'bytes 4-7/8', 'bytes */8', 'bytes 2-5/8', 'bytes 6-7/8']);
});

test('a refused token is replaced once, then reported as needing reconnect', async () => {
  let calls = 0;
  const ok = client(() => (++calls === 1 ? res(401) : res(200, { user: { emailAddress: 'a@b.c' } })));
  expect(await ok.drive.userEmail()).toBe('a@b.c');
  expect(ok.token).toHaveBeenLastCalledWith(true);

  const refused = client(() => res(401));
  await expect(refused.drive.userEmail()).rejects.toMatchObject({ kind: 'auth' });
});

test('errors map to what the user can do about them', async () => {
  const kind = async (response: Response) => {
    const { drive } = client(() => response);
    try { await drive.createFolder('x'); } catch (e) { return (e as DriveError).kind; }
  };
  expect(await kind(res(403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }))).toBe('quota');
  expect(await kind(res(403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } }))).toBe('network');
  expect(await kind(res(503))).toBe('network');
  expect(await kind(res(400, { error: { errors: [{ reason: 'badRequest' }] } }))).toBe('other');
  const offline = client(() => { throw new TypeError('Network request failed'); });
  await expect(offline.drive.userEmail()).rejects.toMatchObject({ kind: 'network' });
});

test('folder lookups escape the name and treat a missing or trashed folder as gone', async () => {
  const { drive, calls } = client((url) => {
    if (url.includes('/files?q=')) return res(200, { files: [{ id: 'f1' }] });
    if (url.includes('/files/gone')) return res(404);
    return res(200, { id: 'trashed', trashed: true });
  });
  expect(await drive.findFolder("Bob's backups")).toBe('f1');
  expect(decodeURIComponent(calls[0].url)).toContain("name='Bob\\'s backups' and trashed=false");
  expect(await drive.folderExists('gone')).toBe(false);
  expect(await drive.folderExists('trashed')).toBe(false);
});

test('deleting a file that is already gone succeeds', async () => {
  const { drive } = client(() => res(404));
  await expect(drive.remove('gone')).resolves.toBeUndefined();
});

test('createFolder nests a folder inside a parent', async () => {
  const { drive, calls } = client((url, init) => {
    if (url.includes('/files') && init.method === 'POST') return res(200, { id: 'folder-2' });
    return res(404);
  });
  expect(await drive.createFolder('Passport', 'folder-1')).toBe('folder-2');
  expect(JSON.parse(calls[0].init.body as string)).toEqual({
    name: 'Passport', parents: ['folder-1'], mimeType: 'application/vnd.google-apps.folder',
  });
});

test('createFolder without a parent goes to root', async () => {
  const { drive, calls } = client((url, init) => {
    if (url.includes('/files') && init.method === 'POST') return res(200, { id: 'folder-1' });
    return res(404);
  });
  await drive.createFolder('Doc Keeper Backups');
  expect(JSON.parse(calls[0].init.body as string)).toEqual({
    name: 'Doc Keeper Backups', mimeType: 'application/vnd.google-apps.folder',
  });
  expect(calls[0].url).not.toContain('parents');
});

test('rename changes a file name', async () => {
  const { drive, calls } = client((url, init) => {
    if (url.includes('/files/f1') && init.method === 'PATCH') return res(200, { id: 'f1' });
    return res(404);
  });
  await drive.rename('f1', 'Passport (2).pdf');
  expect(calls[0].init.method).toBe('PATCH');
  expect(JSON.parse(calls[0].init.body as string)).toEqual({ name: 'Passport (2).pdf' });
  expect(calls[0].url).toBe(`${API}/files/f1?fields=id`);
});

test('move changes a file parent', async () => {
  const { drive, calls } = client((url) => {
    if (url.includes('fields=parents')) return res(200, { parents: ['folder-1'] });
    return res(200, {});
  });
  await drive.move('f1', 'folder-2');
  expect(calls).toHaveLength(2);
  expect(calls[1].init.method).toBe('PATCH');
  expect(decodeURIComponent(calls[1].url)).toContain('addParents=folder-2');
  expect(decodeURIComponent(calls[1].url)).toContain('removeParents=folder-1');
});

test('move keeps files at root when they have no parents', async () => {
  const { drive, calls } = client((url) => {
    if (url.includes('fields=parents')) return res(200, { parents: [] });
    return res(200, {});
  });
  await drive.move('f1', 'folder-2');
  expect(decodeURIComponent(calls[1].url)).toContain('addParents=folder-2');
  expect(decodeURIComponent(calls[1].url)).not.toContain('removeParents');
});

test('replace starts a resumable PATCH session on the file and sends the chunks', async () => {
  const received: number[] = [];
  const { drive, calls } = client((url, init) => {
    if (url.includes('uploadType=resumable')) return res(200, {}, { Location: 'https://session' });
    received.push(...(init.body as Uint8Array));
    return received.length < 6 ? res(308, undefined, { Range: `bytes=0-${received.length - 1}` }) : res(200, { id: 'f1' });
  });
  const bytes = Uint8Array.from({ length: 6 }, (_, i) => i);
  expect(await drive.replace('f1', bytes)).toBe('f1');
  expect(calls[0].init.method).toBe('PATCH');
  expect(calls[0].url).toContain('/files/f1?uploadType=resumable');
  expect(JSON.parse(calls[0].init.body as string)).toEqual({});
  expect(received).toEqual([...bytes]);
  expect(header(calls[0].init, 'X-Upload-Content-Length')).toBe('6');
  expect(calls.slice(1).map((c) => header(c.init, 'Content-Range'))).toEqual(['bytes 0-3/6', 'bytes 4-5/6']);
});

test('list follows nextPageToken until there are no more pages', async () => {
  let page = 0;
  const { drive, calls } = client((url) => {
    page++;
    if (page === 1) return res(200, {
      files: [{ id: 'a', name: 'a.txt', size: '1', createdTime: 't1', mimeType: 'text/plain' }],
      nextPageToken: 'page2',
    });
    return res(200, {
      files: [{ id: 'b', name: 'b.pdf', size: '2', createdTime: 't2', mimeType: 'application/vnd.google-apps.folder' }],
    });
  });
  const result = await drive.list('folder');
  expect(result).toEqual([
    { id: 'a', name: 'a.txt', size: 1, createdTime: 't1', folder: false, mimeType: 'text/plain' },
    { id: 'b', name: 'b.pdf', size: 2, createdTime: 't2', folder: true, mimeType: 'application/vnd.google-apps.folder' },
  ]);
  expect(calls).toHaveLength(2);
  expect(decodeURIComponent(calls[1].url)).toContain('pageToken=page2');
});

test('trash marks a file trashed instead of deleting it', async () => {
  const { drive, calls } = client((url, init) => {
    if (url.includes('/files/trash-me') && init.method === 'PATCH') return res(200, { trashed: true });
    return res(404);
  });
  await expect(drive.trash('trash-me')).resolves.toBeUndefined();
  expect(JSON.parse(calls[0].init.body as string)).toEqual({ trashed: true });
});

test('list reports each file\'s md5Checksum, so contents can be compared without downloading', async () => {
  const { drive, calls } = client(() => res(200, {
    files: [{ id: 'a', name: 'a.jpg', size: '3', createdTime: 't1', mimeType: 'application/octet-stream', md5Checksum: 'abc' }],
  }));
  expect(await drive.list('folder')).toEqual([{ id: 'a', name: 'a.jpg', size: 3, createdTime: 't1', folder: false, mimeType: 'application/octet-stream', md5Checksum: 'abc' }]);
  expect(decodeURIComponent(calls[0].url)).toContain('fields=files(id,name,size,createdTime,mimeType,md5Checksum)');
});

test('fileInfo gives a file\'s metadata, and null once it is trashed or deleted', async () => {
  const { drive, calls } = client((url) => {
    if (url.includes('/files/here?')) return res(200, { id: 'here', name: 'front.jpg', size: '3', createdTime: 't', mimeType: 'application/octet-stream', md5Checksum: 'm', trashed: false });
    if (url.includes('/files/dir?')) return res(200, { id: 'dir', name: 'Travel', createdTime: 't', mimeType: 'application/vnd.google-apps.folder' });
    if (url.includes('/files/binned?')) return res(200, { id: 'binned', name: 'x', createdTime: 't', mimeType: 'text/plain', trashed: true });
    if (url.includes('/files/broken?')) return res(400);
    return res(404);
  });
  expect(await drive.fileInfo('here')).toEqual({ id: 'here', name: 'front.jpg', size: 3, createdTime: 't', folder: false, mimeType: 'application/octet-stream', md5Checksum: 'm' });
  expect(await drive.fileInfo('dir')).toEqual({ id: 'dir', name: 'Travel', size: 0, createdTime: 't', folder: true, mimeType: 'application/vnd.google-apps.folder' });
  expect(await drive.fileInfo('binned')).toBeNull();
  expect(await drive.fileInfo('gone')).toBeNull();
  await expect(drive.fileInfo('broken')).rejects.toMatchObject({ kind: 'other' });
  expect(decodeURIComponent(calls[0].url)).toContain('fields=id,name,size,createdTime,mimeType,md5Checksum,trashed');
});
