import { parseShareIntent } from 'expo-share-intent/build/utils';
import { copyShared } from '../sharedFiles';
import { importRefusal, MAX_IMPORT_PDF_BYTES } from '../importPolicy';

const mockCopies: Array<[string, string]> = [];
const mockDeleted: string[] = [];
let mockByteLength = 0;
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(parent: { uri: string }, name: string) { this.uri = `${parent.uri}/${name}`; }
    create() {}
  }
  class File {
    uri: string;
    constructor(parent: string | { uri: string }, name?: string) {
      this.uri = typeof parent === 'string' ? parent : `${parent.uri}/${name}`;
    }
    get exists() { return true; }
    async copy(to: File) { mockCopies.push([this.uri, to.uri]); }
    async bytes() { return { byteLength: mockByteLength }; }
    delete() { mockDeleted.push(this.uri); }
  }
  return { Directory, File, Paths: { cache: { uri: 'file:///cache' } } };
});

beforeEach(() => {
  mockCopies.length = 0;
  mockDeleted.length = 0;
  mockByteLength = 0;
});

test('copies a content URI directly into app cache without deleting the provider file', async () => {
  const copies = await copyShared([{ path: 'content://media/images/38', mimeType: 'image/jpeg', fileName: 'front.jpg' }]);
  expect(mockCopies).toEqual([['content://media/images/38', copies[0].path]]);
  expect(copies[0].path).toMatch(/^file:\/\/\/cache\/shared\/\d+-[a-z0-9]+-0\.jpg$/);
  expect(mockDeleted).toEqual([]);
});

test('uses an unfamiliar Drive provider URI even when native metadata reports a bogus local path', async () => {
  const uri = 'content://com.google.android.apps.docs.storage/document/acc%3D1%3Bdoc%3Dabc';
  const { files } = parseShareIntent({
    type: 'file',
    files: [{
      contentUri: uri,
      filePath: '/document/acc=1;doc=abc',
      fileName: 'front.jpg',
      mimeType: 'image/jpeg',
      width: null,
      height: null,
      duration: null,
    }],
  }, {});

  const copies = await copyShared(files ?? []);

  expect(mockCopies).toEqual([[uri, copies[0].path]]);
  expect(mockDeleted).toEqual([]);
});

test('measures a copied shared PDF when its provider omitted size', async () => {
  mockByteLength = MAX_IMPORT_PDF_BYTES + 1;
  const [copy] = await copyShared([{ path: 'content://drive/document/abc', mimeType: 'application/pdf', fileName: 'large.pdf', size: null }]);
  expect(copy.size).toBe(MAX_IMPORT_PDF_BYTES + 1);
  expect(importRefusal(copy)).toBe('pdf-too-large');
  expect(mockDeleted).toEqual([]);
});
