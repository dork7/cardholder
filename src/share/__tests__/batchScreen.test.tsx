import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import BatchAddScreen from '../../../app/batch-add';
import { images as mockImages, makeStore } from '../../../test/fixtures';
import { strings } from '../../strings';
import { takePendingShared } from '../sharedIn';

let mockPhone: Awaited<ReturnType<typeof makeStore>>;
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockPick = jest.fn();
const mockDisablePrevention = jest.fn();
const mockPreventRemove = jest.fn((_prevent: boolean) => mockDisablePrevention);
jest.mock('react-native-image-crop-picker', () => ({ openPicker: jest.fn() }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ space: 'travel' }),
  useRouter: () => ({ back: mockBack, replace: mockReplace }),
  useNavigation: () => ({ dispatch: jest.fn() }),
  usePreventRemove: (prevent: boolean) => mockPreventRemove(prevent),
}));
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({ cards: [], services: mockPhone, unlocked: false, refresh: mockRefresh }),
}));
jest.mock('../batchImport', () => ({
  ...jest.requireActual('../batchImport'),
  pickBatchFiles: () => mockPick(),
  batchImages: jest.fn(async (item) => mockImages(item.name)),
}));

const first = { path: 'file:///tmp/first.jpg', fileName: 'first.jpg', mimeType: 'image/jpeg' };
const second = { path: 'file:///tmp/second.jpg', fileName: 'second.jpg', mimeType: 'image/jpeg' };

beforeEach(async () => {
  jest.clearAllMocks();
  mockPhone = await makeStore();
  mockPick.mockResolvedValue([first, second]);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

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
