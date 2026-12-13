import { getDocumentAsync } from 'expo-document-picker';
import { pickDriveFiles } from '../batchImport';
import { importRefusal, MAX_IMPORT_PDF_BYTES } from '../importPolicy';
import { strings } from '../../strings';

jest.mock('react-native-image-crop-picker', () => ({ openPicker: jest.fn() }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('../../images/capture', () => ({ ...jest.requireActual('../../images/capture'), discardFile: jest.fn() }));

const picker = getDocumentAsync as jest.Mock;

test('native document picker accepts PDF and supported photos while explaining rejected files', async () => {
  picker.mockResolvedValue({ canceled: false, assets: [
    { uri: 'file:///cache/a.pdf', name: 'a.pdf', mimeType: 'application/pdf', size: MAX_IMPORT_PDF_BYTES },
    { uri: 'file:///cache/b.heic', name: 'b.heic', mimeType: 'image/heic', size: 100 },
    { uri: 'file:///cache/c.pdf', name: 'c.pdf', mimeType: 'application/pdf', size: MAX_IMPORT_PDF_BYTES + 1 },
    { uri: 'file:///cache/d.gif', name: 'd.gif', mimeType: 'image/gif', size: 100 },
  ] });
  const result = await pickDriveFiles();
  expect(picker).toHaveBeenCalledWith({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  expect(result.files.map((file) => file.fileName)).toEqual(['a.pdf', 'b.heic']);
  expect(result.refused).toEqual(['pdf-too-large', 'unsupported']);
});

test('file extension is a fallback when the provider omits a useful MIME type', () => {
  expect(importRefusal({ path: 'content://1', fileName: 'scan.PNG', mimeType: '' })).toBeNull();
  expect(importRefusal({ path: 'content://2', fileName: 'scan.pdf', mimeType: 'application/octet-stream' })).toBeNull();
  expect(importRefusal({ path: 'content://3', fileName: 'scan.pdf', mimeType: 'text/plain' })).toBe('unsupported');
});

test('missing picker size is measured from the copied PDF and refused with the oversized reason', async () => {
  picker.mockResolvedValue({ canceled: false, assets: [
    { uri: 'file:///cache/oversized.pdf', name: 'oversized.pdf', mimeType: 'application/pdf' },
  ] });
  const measure = jest.fn(async () => MAX_IMPORT_PDF_BYTES + 1);
  const result = await pickDriveFiles(measure);
  expect(measure).toHaveBeenCalledWith('file:///cache/oversized.pdf');
  expect(result).toEqual({ files: [], refused: ['pdf-too-large'] });
  expect(strings.batchAdd.refusal[result.refused[0]]).toBe('PDF is over 10 MB. Choose a smaller PDF.');
});
