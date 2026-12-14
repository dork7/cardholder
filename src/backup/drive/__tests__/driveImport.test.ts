import { images } from '../../../../test/fixtures';
import { setup, top } from '../../../../test/readableMirrorHarness';
import { base64, utf8 } from '../../../crypto/bytes';
import { batchItem, saveBatch } from '../../../share/batchImport';
import { stageDriveDocuments } from '../driveImport';

const mockCache = new Map<string, Uint8Array>();
jest.mock('react-native-image-crop-picker', () => ({ openPicker: jest.fn() }));
jest.mock('expo-file-system', () => ({
  Directory: class { create() {} },
  File: class {
    uri: string;
    constructor(parent: unknown, name?: string) { this.uri = name ? `file:///cache/${name}` : String(parent); }
    get exists() { return mockCache.has(this.uri); }
    create() {}
    write(bytes: Uint8Array) { mockCache.set(this.uri, bytes); }
    delete() { mockCache.delete(this.uri); }
  },
  Paths: { cache: {} },
}));

test('the next readable mirror run copies imported documents into their Space and preserves the Drive originals', async () => {
  const { backup, drive, store, enable, run, calls } = await setup();
  await enable();
  const sourceFolder = await drive.client.createFolder('Originals');
  const pdfBytes = utf8.encode('%PDF-1.7');
  const photoBytes = utf8.encode('Source photo');
  const pdfId = drive.dropFile(sourceFolder, 'Lease.pdf', pdfBytes);
  const photoId = drive.dropFile(sourceFolder, 'Cover.heic', photoBytes);

  // Drive only makes the originals visible to drive.file when Picker grants these file IDs.
  drive.grant(pdfId);
  drive.grant(photoId);
  const result = await stageDriveDocuments(drive.client, [pdfId, photoId]);
  expect(result.issues).toEqual([]);
  const items = result.files.map((file) => batchItem(file, { tags: '', personId: null, spaceId: 'home' }, true));
  const saved = await saveBatch(store, items, () => {}, async (item) => {
    const bytes = mockCache.get(item.file.path)!;
    const image = images(utf8.decode(bytes));
    return item.file.mimeType === 'application/pdf'
      ? { ...image, pdf: { pdfBase64: base64.encode(bytes), coverPage: 0, pageCount: 1 } }
      : image;
  });
  expect(saved.saved.map((card) => card.name)).toEqual(['Lease', 'Cover']);
  expect(mockCache.size).toBe(0);
  expect(top(drive)['Home/']).toEqual({});

  await run();
  expect(top(drive)['Home/']).toEqual({
    'Lease/': { 'Lease.pdf': 'file', 'details.json': 'file' },
    'Cover/': { 'front.jpg': 'file', 'details.json': 'file' },
  });
  expect(drive.dropped.get(pdfId)).toMatchObject({ name: 'Lease.pdf', bytes: pdfBytes, parent: sourceFolder, trashed: false });
  expect(drive.dropped.get(photoId)).toMatchObject({ name: 'Cover.heic', bytes: photoBytes, parent: sourceFolder, trashed: false });
  expect(calls()).toMatchObject({ move: [], trash: [], remove: [], replace: [], rename: [] });
});
