import { frontImage, makeStore } from '../../../test/fixtures';
import { cardTextRecognizer } from '../../analysis/recognizer';
import { batchItem, mergeBatchPhotos, saveBatch } from '../batchImport';

const mockStack = jest.fn();
const mockDiscard = jest.fn();
const mockWrite = jest.fn();
jest.mock('../../images/pdf', () => ({ canPickPdf: true, canMergePhotos: true, stackImages: (uris: string[]) => mockStack(uris) }));
jest.mock('../../images/capture', () => ({ discardFile: (path: string) => mockDiscard(path) }));
jest.mock('../../analysis/readPhoto', () => ({ ...jest.requireActual('../../analysis/readPhoto'), canReadText: true }));
jest.mock('react-native-image-crop-picker', () => ({}));
jest.mock('expo-file-system', () => ({
  Directory: class { create() {} },
  File: class {
    uri: string;
    constructor(_parent: unknown, name: string) { this.uri = `file:///cache/${name}`; }
    create() {}
    write(bytes: unknown) { mockWrite(bytes); }
  },
  Paths: { cache: {} },
}));

const photo = (name: string, tags = '') => ({
  ...batchItem({ path: `file:///tmp/${name}.jpg`, fileName: `${name}.jpg`, mimeType: 'image/jpeg' }, { tags, personId: null, spaceId: 'travel' as const }),
  cropped: frontImage(name),
});
const read = (text: (jpeg: string) => string) => jest.spyOn(cardTextRecognizer, 'recognize').mockImplementation(async (jpeg) => ({
  lines: [{ text: text(jpeg), confidence: 1, box: { x: 0, y: 0, width: 1, height: 1 } }],
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockStack.mockResolvedValue('file:///cache/merged.jpg');
});
afterEach(() => jest.restoreAllMocks());

test('stacks the first photo on the second and keeps the name, both sets of tags and the Space', async () => {
  read(() => 'Lease');
  const merged = await mergeBatchPhotos(photo('one', 'Home, Trip'), { ...photo('two', 'trip, Car'), name: 'Other' });
  expect(merged).toMatchObject({
    file: { path: 'file:///cache/merged.jpg', mimeType: 'image/jpeg' }, name: 'one', tags: 'Home, Trip, Car', spaceId: 'travel', cropped: null, rotation: 0,
  });
  expect(merged.paymentNumber).toBeUndefined();
  const [uris] = mockStack.mock.calls[0];
  expect(uris).toHaveLength(2);
  expect(new Set(uris).size).toBe(2);
  // The plaintext copies handed to the native side are deleted.
  expect(mockDiscard.mock.calls.map(([path]) => path).sort()).toEqual([...uris].sort());
});

test('the copies are deleted when stacking fails', async () => {
  read(() => 'Lease');
  mockStack.mockRejectedValue(new Error('no memory'));
  await expect(mergeBatchPhotos(photo('one'), photo('two'))).rejects.toThrow('no memory');
  expect(mockDiscard).toHaveBeenCalledTimes(2);
});

test('a payment number on either photo is confirmed and suppresses the text, even when the merged picture is too small to show it', async () => {
  const { store } = await makeStore();
  const number = '4111111111111111';
  const second = photo('two');
  read((jpeg) => (jpeg === second.cropped.jpegBase64 ? number : 'CVV 123'));
  const merged = await mergeBatchPhotos(photo('one'), second);
  expect(merged.paymentNumber).toBe(number);

  const confirm = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const image = async () => ({ front: frontImage('merged'), back: null });
  const declined = await saveBatch(store, [merged], () => {}, image, undefined, confirm);
  expect(declined.saved).toEqual([]);
  expect(await store.count()).toBe(0);
  const { saved } = await saveBatch(store, [merged], () => {}, image, undefined, confirm);
  expect(confirm.mock.calls).toEqual([[number], [number]]);
  expect(saved[0]).toMatchObject({ paymentCard: { number }, readText: null, expiresOn: null });
});
