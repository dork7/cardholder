import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import BatchAddScreen from '../../../app/batch-add';
import { images as mockImages, makeStore } from '../../../test/fixtures';
import { createSettings } from '../../storage/settings';
import { PDF_MAX_BYTES } from '../../config';
import { utf8 } from '../../crypto/bytes';
import { strings } from '../../strings';
import { PhotoUnreadError } from '../batchImport';
import { takePendingShared } from '../sharedIn';

let mockPhone: Awaited<ReturnType<typeof makeStore>> & { settings: ReturnType<typeof createSettings> };
const mockNativePicker = jest.fn();
const mockFileInfo = jest.fn();
const mockDownload = jest.fn();
jest.mock('expo', () => {
  require('react-native').Platform.OS = 'android';
  return {
    ...jest.requireActual('expo'),
    requireOptionalNativeModule: (name: string) => name === 'GoogleDriveAuth'
      ? { isAvailable: () => true, pickFiles: () => mockNativePicker() }
      : null,
  };
});
jest.mock('../../backup/drive/driveConnect', () => ({
  connect: () => ({ fileInfo: mockFileInfo, download: mockDownload }),
}));
jest.mock('expo-file-system', () => ({
  Directory: class { create() {} },
  File: class {
    uri: string;
    constructor(parent: unknown, name?: string) { this.uri = name ? `file:///cache/${name}` : String(parent); }
    copy() {}
    create() {}
    write() {}
  },
  Paths: { cache: {} },
}));
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockPick = jest.fn();
const mockMerge = jest.fn();
const mockDisablePrevention = jest.fn();
const mockPreventRemove = jest.fn((_prevent: boolean) => mockDisablePrevention);
const mockPickPhotos = jest.fn();
jest.mock('react-native-image-crop-picker', () => ({ openPicker: () => mockPickPhotos() }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ space: 'travel' }),
  useRouter: () => ({ back: mockBack, replace: mockReplace }),
  usePreventRemove: (prevent: boolean) => mockPreventRemove(prevent),
}));
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({ cards: [], services: mockPhone, unlocked: false, refresh: mockRefresh }),
}));
jest.mock('../../images/pdf', () => ({ ...jest.requireActual('../../images/pdf'), canMergePhotos: true }));
jest.mock('../batchImport', () => ({
  ...jest.requireActual('../batchImport'),
  pickBatchFiles: () => mockPick(),
  mergeBatchPhotos: (...items: unknown[]) => mockMerge(...items),
  batchImages: jest.fn(async (item) => ({
    ...mockImages(item.name),
    ...(item.file.mimeType === 'application/pdf' && { pdf: { pdfBase64: 'UERG', pageCount: 1, coverPage: 0 } }),
  })),
}));

const first = { path: 'file:///tmp/first.jpg', fileName: 'first.jpg', mimeType: 'image/jpeg' };
const second = { path: 'file:///tmp/second.jpg', fileName: 'second.jpg', mimeType: 'image/jpeg' };

beforeEach(async () => {
  jest.clearAllMocks();
  const phone = await makeStore();
  mockPhone = { ...phone, settings: createSettings(phone.db) };
  mockPick.mockResolvedValue([first, second]);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('library timestamps leave the name blank while readable photo names survive', async () => {
  mockPickPhotos.mockResolvedValueOnce(['1798144701828.jpg', '1798144701829', 'City Library.jpg'].map((filename) => ({
    path: `file:///tmp/${filename}`, mime: 'image/jpeg', filename,
  })));
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByRole('button', { name: strings.batchAdd.photoLibrary }));
  expect(screen.getByTestId('batch-name').props.value).toBe('');
  await fireEvent.changeText(screen.getByTestId('batch-name'), 'My card');
  await fireEvent.press(screen.getByTestId('batch-item-1'));
  expect(screen.getByTestId('batch-name').props.value).toBe('');
  await fireEvent.press(screen.getByTestId('batch-item-2'));
  expect(screen.getByTestId('batch-name').props.value).toBe('City Library');
  await fireEvent.press(screen.getByTestId('batch-save'));
  expect((await mockPhone.store.list()).map(({ name }) => name).sort()).toEqual(['', 'City Library', 'My card']);
});

test('Choose from Files keeps even a timestamp-shaped filename', async () => {
  mockPick.mockResolvedValueOnce([{ ...first, fileName: '1798144701828.jpg' }]);
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  expect(screen.getByTestId('batch-name').props.value).toBe('1798144701828');
});

test('reviews the selection, applies shared settings, and saves an individual override', async () => {
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  expect(screen.getByTestId('batch-name').props.value).toBe('first');
  await fireEvent.press(screen.getByRole('button', { name: strings.batchAdd.defaults }));
  expect(screen.getByRole('header', { name: strings.batchAdd.defaults })).toBeTruthy();
  await fireEvent.changeText(screen.getAllByTestId('batch-tags').at(-1)!, 'All');
  await fireEvent.press(screen.getByRole('button', { name: strings.batchAdd.apply }));
  await fireEvent.press(screen.getByTestId('batch-item-1'));
  await fireEvent.changeText(screen.getByTestId('batch-name'), 'Renamed');
  await fireEvent.changeText(screen.getByTestId('batch-tags'), 'Only this one');
  await fireEvent.press(screen.getByTestId('batch-save'));
  expect(await mockPhone.store.list()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'first', tags: ['All'], spaceId: 'travel' }),
    expect.objectContaining({ name: 'Renamed', tags: ['Only this one'], spaceId: 'travel' }),
  ]));
  expect(mockBack).toHaveBeenCalled();
  expect(mockPreventRemove).toHaveBeenLastCalledWith(false);
  expect(mockDisablePrevention.mock.invocationCallOrder[0]).toBeLessThan(mockBack.mock.invocationCallOrder[0]);
});

test('a bad tag on another file stops the entire batch and shows only the tag error', async () => {
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  await fireEvent.changeText(screen.getByTestId('batch-tags'), 'Boat, A tag name longer than twenty four');
  expect(screen.getByText(strings.edit.errors['bad-tags'])).toBeTruthy();
  await fireEvent.press(screen.getByTestId('batch-item-1'));
  await fireEvent.press(screen.getByTestId('batch-save'));
  expect(screen.queryByText(strings.batchAdd.failed)).toBeNull();
  expect(screen.getByText(strings.edit.errors['bad-tags'])).toBeTruthy();
  expect(await mockPhone.store.list()).toHaveLength(0);
  await fireEvent.changeText(screen.getByTestId('batch-tags'), 'Boat, Travel');
  expect(screen.queryByText(strings.edit.errors['bad-tags'])).toBeNull();
  await fireEvent.press(screen.getByTestId('batch-save'));
  expect(await mockPhone.store.list()).toHaveLength(2);
});

test('changing the batch Space updates existing files and files added later', async () => {
  mockPick.mockResolvedValueOnce([first]).mockResolvedValueOnce([second]);
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  await fireEvent.press(screen.getByTestId('assign-space-home'));
  await fireEvent.press(screen.getByTestId('batch-choose'));
  await fireEvent.press(screen.getByTestId('batch-save'));
  expect((await mockPhone.store.list()).map(({ spaceId }) => spaceId)).toEqual(['home', 'home']);
});

test('two photos still offer the original front and back workflow', async () => {
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  expect(mockPreventRemove).toHaveBeenLastCalledWith(true);
  await fireEvent.press(screen.getByRole('button', { name: strings.batchAdd.pair }));
  expect(mockReplace).toHaveBeenCalledWith('/edit/new?space=travel');
  expect(mockPreventRemove).toHaveBeenLastCalledWith(false);
  expect(mockDisablePrevention.mock.invocationCallOrder[0]).toBeLessThan(mockReplace.mock.invocationCallOrder[0]);
  expect(takePendingShared()).toEqual({ kind: 'photos', paths: [first.path, second.path] });
});


const third = { path: 'file:///tmp/third.jpg', fileName: 'third.jpg', mimeType: 'image/jpeg' };
const merged = { path: 'file:///cache/merged.jpg', mimeType: 'image/jpeg' };

test('exactly two photos can be merged into one, which stays in the review and is saved once', async () => {
  mockPick.mockResolvedValueOnce([first]).mockResolvedValueOnce([second]);
  mockMerge.mockImplementation(async (a, b) => ({ ...a, file: merged, name: `${a.name} and ${b.name}` }));
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  expect(screen.queryByTestId('batch-merge')).toBeNull();
  await fireEvent.press(screen.getByTestId('batch-choose'));
  expect(screen.getByRole('button', { name: strings.batchAdd.pair })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: strings.batchAdd.merge }));
  expect(mockMerge).toHaveBeenCalledWith(expect.objectContaining({ file: first }), expect.objectContaining({ file: second }));
  expect(screen.getByTestId('batch-name').props.value).toBe('first and second');
  expect(screen.queryByTestId('batch-item-1')).toBeNull();
  expect(screen.queryByTestId('batch-merge')).toBeNull();
  await fireEvent.press(screen.getByTestId('batch-save'));
  expect((await mockPhone.store.list()).map(({ name }) => name)).toEqual(['first and second']);
});

test('a merge that fails keeps both photos and says so', async () => {
  mockMerge.mockRejectedValue(new Error('no memory'));
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  await fireEvent.press(screen.getByTestId('batch-merge'));
  expect(screen.getByTestId('batch-merge-status')).toHaveTextContent(strings.batchAdd.mergeFailed);
  expect(screen.getByTestId('batch-item-1')).toBeTruthy();
});

test('a merge stopped because a photo could not be read says why and keeps both photos', async () => {
  mockMerge.mockRejectedValue(new PhotoUnreadError());
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  await fireEvent.press(screen.getByTestId('batch-merge'));
  expect(screen.getByTestId('batch-merge-status')).toHaveTextContent(strings.batchAdd.mergeUnread);
  expect(screen.getByTestId('batch-item-1')).toBeTruthy();
});

test('merging is not offered for a PDF or for three photos', async () => {
  mockPick.mockResolvedValueOnce([first, { path: 'file:///tmp/a.pdf', fileName: 'a.pdf', mimeType: 'application/pdf' }]);
  const view = await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  expect(screen.queryByTestId('batch-merge')).toBeNull();
  await view.unmount();
  mockPick.mockResolvedValueOnce([first, second, third]);
  await render(<BatchAddScreen />);
  await fireEvent.press(screen.getByTestId('batch-choose'));
  expect(screen.queryByTestId('batch-merge')).toBeNull();
});

async function driveMode(mode: 'encrypted' | 'readable') {
  await mockPhone.settings.set('driveBackup', JSON.stringify({
    frequency: 'daily', folderId: 'backup', lastRun: 0, files: [], mode,
  }));
}

test('Add from Drive picks multiple files, reports rejected files, and saves in the chosen Space', async () => {
  await driveMode('readable');
  mockNativePicker.mockResolvedValue({ status: 'ok', accessToken: 'picked-token', fileIds: ['png', 'pdf', 'big', 'other'] });
  mockFileInfo.mockImplementation(async (id: string) => ({
    png: { name: 'Front image.png', mimeType: 'image/png', size: 3 },
    pdf: { name: 'Lease.pdf', mimeType: 'application/pdf', size: 3 },
    big: { name: 'Big.pdf', mimeType: 'application/pdf', size: PDF_MAX_BYTES + 1 },
    other: { name: 'Document.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 9 },
  })[id as 'png' | 'pdf' | 'big' | 'other']);
  mockDownload.mockResolvedValue(utf8.encode('PDF'));
  await render(<BatchAddScreen />);
  await fireEvent.press(await screen.findByTestId('batch-drive'));
  expect(mockNativePicker).toHaveBeenCalledTimes(1);
  expect(mockDownload.mock.calls).toEqual([['png'], ['pdf']]);
  expect(screen.getByTestId('batch-import-status')).toHaveTextContent(/PDFs must be 10 MB or smaller/);
  expect(screen.getByTestId('batch-import-status')).toHaveTextContent(/Choose a PDF, JPG, PNG or HEIC file/);
  await fireEvent.press(screen.getByTestId('assign-space-home'));
  await fireEvent.press(screen.getByTestId('batch-save'));
  expect(await mockPhone.store.list()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Front image', spaceId: 'home', pdf: null, hasBack: false }),
    expect.objectContaining({ name: 'Lease', spaceId: 'home', pdf: expect.objectContaining({ pageCount: 1 }) }),
  ]));
});

test('encrypted Drive mode does not offer the picker', async () => {
  await driveMode('encrypted');
  await render(<BatchAddScreen />);
  expect(screen.queryByTestId('batch-drive')).toBeNull();
});

test('cancelling the Drive Picker leaves the review empty', async () => {
  await driveMode('readable');
  mockNativePicker.mockResolvedValue({ status: 'cancelled' });
  await render(<BatchAddScreen />);
  await fireEvent.press(await screen.findByTestId('batch-drive'));
  expect(screen.queryByTestId('batch-name')).toBeNull();
  expect(screen.queryByTestId('batch-import-status')).toBeNull();
  expect(mockFileInfo).not.toHaveBeenCalled();
});
