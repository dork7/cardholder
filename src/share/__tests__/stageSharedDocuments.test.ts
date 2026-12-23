import { PDF_MAX_BYTES } from '../../config';
import { stageSharedDocuments } from '../stageSharedDocuments';
import { copyShared, discardShared } from '../sharedFiles';

let mockCopiedSize: number | null = null;
let mockCopiedBytes = 0;
jest.mock('expo-file-system', () => ({
  File: class {
    size = mockCopiedSize;
    async bytes() { return { byteLength: mockCopiedBytes }; }
  },
}));
jest.mock('../sharedFiles', () => ({
  copyShared: jest.fn(async (files) => files.map((file: object) => ({ ...file, path: 'file:///cache/shared/large.pdf' }))),
  discardShared: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockCopiedSize = null;
  mockCopiedBytes = 0;
});

test('refuses a shared PDF over 10 MB when the provider and cache omit its size', async () => {
  mockCopiedBytes = PDF_MAX_BYTES + 1;
  const result = await stageSharedDocuments([{ path: 'content://drive/document/abc', mimeType: 'application/pdf', fileName: 'large.pdf', size: null }]);
  expect(copyShared).toHaveBeenCalledWith([expect.objectContaining({ path: 'content://drive/document/abc' })]);
  expect(result).toEqual({ files: [], issues: [{ fileName: 'large.pdf', reason: 'tooLarge' }] });
  expect(discardShared).toHaveBeenCalledWith(['file:///cache/shared/large.pdf']);
});
