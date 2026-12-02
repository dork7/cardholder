import { fireEvent, render, screen } from '@testing-library/react-native';
import SpacesScreen from '../../../app/spaces';
import { makeStore } from '../../../test/fixtures';
import { createUndo } from '../../app/undo';
import { strings } from '../../strings';
import { SpaceField } from '../SpaceField';
import { CustomSpace, SpaceId } from '../spaces';

let mockPhone: Awaited<ReturnType<typeof makeStore>>;
let mockSpaces: CustomSpace[];
let mockRoute: SpaceId | undefined;
const mockCards: [] = [];
const mockNotes: [] = [];
const mockFolders: [] = [];
const mockSetParams = jest.fn(({ space }: { space: SpaceId }) => { mockRoute = space; });
const mockUndo = createUndo();
const mockRefresh = async () => { mockSpaces = await mockPhone.store.spaces.list(); };

jest.mock('../../share/shareCard', () => ({ shareCards: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ setParams: mockSetParams, push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({ space: mockRoute }),
  useFocusEffect: jest.fn(),
}));
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({
    services: mockPhone, spaces: mockSpaces, cards: mockCards, notes: mockNotes, folders: mockFolders,
    refresh: mockRefresh, undo: mockUndo,
  }),
}));

beforeEach(async () => {
  mockPhone = await makeStore();
  mockSpaces = [];
  mockRoute = undefined;
  mockSetParams.mockClear();
});

test('create from the Spaces tab, then recolour, rename and confirm deletion', async () => {
  await render(<SpacesScreen />);
  await fireEvent.press(screen.getByTestId('new-space'));
  await fireEvent.changeText(screen.getByTestId('space-name'), 'Photo trips');
  await fireEvent.press(screen.getByTestId('space-colour-rose'));
  await fireEvent.press(screen.getByTestId('save-space'));
  const [initial] = mockSpaces;
  expect(initial).toMatchObject({ name: 'Photo trips', color: 'rose' });
  expect(mockSetParams).toHaveBeenLastCalledWith({ space: initial.id });
  expect(await screen.findByRole('header', { name: 'Photo trips' })).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: strings.spaces.editSpace }));
  await fireEvent.changeText(screen.getByTestId('space-name'), 'Trips with photos');
  await fireEvent.press(screen.getByTestId('space-colour-sage'));
  await fireEvent.press(screen.getByTestId('save-space'));
  expect(mockSpaces).toEqual([{ ...initial, name: 'Trips with photos', color: 'sage' }]);
  await fireEvent.press(screen.getByRole('button', { name: strings.spaces.deleteSpace }));
  expect(screen.getByText(strings.spaces.confirmMove)).toBeTruthy();
  expect(await mockPhone.store.spaces.list()).toHaveLength(1);
  await fireEvent.press(screen.getByTestId('confirm-action'));
  expect(await mockPhone.store.spaces.list()).toEqual([]);
  expect(mockSetParams).toHaveBeenLastCalledWith({ space: 'personal' });
});

test('a new Space created in a picker is selected in that form', async () => {
  const onChange = jest.fn();
  await render(<SpaceField onChange={onChange} />);
  await fireEvent.press(screen.getByTestId('assign-new-space'));
  await fireEvent.changeText(screen.getByTestId('space-name'), 'Conference');
  await fireEvent.press(screen.getByTestId('save-space'));
  expect(mockSpaces[0].name).toBe('Conference');
  expect(onChange).toHaveBeenCalledWith(mockSpaces[0].id);
});
