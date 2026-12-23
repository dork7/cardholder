const mockReadPageText = jest.fn();
const mockRenderPage = jest.fn();
const mockDelete = jest.fn();
jest.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    readPageText: (...args: unknown[]) => mockReadPageText(...args),
    renderPage: (...args: unknown[]) => mockRenderPage(...args),
  }),
}));
jest.mock('../capture', () => ({ discardFile: (uri: string) => mockDelete(uri) }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  Directory: class { exists = true; },
  File: class {
    exists = true;
    uri: string;
    constructor(dir: unknown, name?: string) { this.uri = name ? `cache/${name}` : String(dir); }
    create() {}
    write() {}
    async base64() { return 'rendered JPEG'; }
    delete() { mockDelete(this.uri); }
  },
  Paths: { cache: 'cache' },
}));

import { READ_TEXT_MAX_LENGTH } from '../../config';
import { readPdfTextPages } from '../pdf';

beforeEach(() => {
  jest.resetAllMocks();
  mockRenderPage.mockResolvedValue({ uri: 'scan.jpg', width: 1200, height: 1600 });
});

const pdf = { pdfBase64: 'UERG', coverPage: 0, pageCount: 3 };

test('reads embedded text and falls back to OCR only for pages without a usable text layer', async () => {
  mockReadPageText.mockResolvedValueOnce(' Cover ').mockResolvedValueOnce(' \n').mockResolvedValueOnce('Last page');
  const recognize = jest.fn(async () => 'A'.repeat(READ_TEXT_MAX_LENGTH + 1));
  const onPage = jest.fn();
  await readPdfTextPages(pdf, recognize, onPage, () => false);
  expect(onPage.mock.calls).toEqual([[0, 'Cover'], [1, 'A'.repeat(READ_TEXT_MAX_LENGTH)], [2, 'Last page']]);
  expect(mockRenderPage).toHaveBeenCalledTimes(1);
  expect(recognize).toHaveBeenCalledWith('rendered JPEG');
  expect(mockDelete.mock.calls).toEqual([['scan.jpg'], [expect.stringMatching(/^cache\/.*\.pdf$/)]]);
});

test('waits for OCR before starting another page and cleans up after cancellation', async () => {
  mockReadPageText.mockResolvedValue(null);
  let cancelled = false;
  const onPage = jest.fn();
  await readPdfTextPages(pdf, async () => {
    expect(mockReadPageText).toHaveBeenCalledTimes(1);
    cancelled = true;
    return 'interrupted';
  }, onPage, () => cancelled);
  expect(mockReadPageText).toHaveBeenCalledTimes(1);
  expect(onPage).not.toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledTimes(2);
});
