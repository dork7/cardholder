import { fireEvent, render, screen, within } from '@testing-library/react-native';
import SpacesScreen from '../../../app/spaces';
import { fields, images, makeStore } from '../../../test/fixtures';
import { createUndo } from '../../app/undo';
import { Card } from '../../cards/types';
import { strings } from '../../strings';
import { palettes } from '../../ui/theme';
import { SpaceField } from '../SpaceField';
import { CustomSpace, SpaceId } from '../spaces';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

let mockPhone: Awaited<ReturnType<typeof makeStore>>;
let mockSpaces: CustomSpace[];
let mockRoute: SpaceId | undefined;
let mockCards: Card[] = [];
const mockNotes: [] = [];
const mockFolders: [] = [];
const mockPush = jest.fn();
const mockSetParams = jest.fn(({ space }: { space: SpaceId }) => { mockRoute = space; });
const mockUndo = createUndo();
const mockRefresh = async () => {
  mockSpaces = await mockPhone.store.spaces.list();
  mockCards = await mockPhone.store.list();
};

jest.mock('../../share/shareCard', () => ({ shareCards: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ setParams: mockSetParams, push: mockPush, replace: jest.fn() }),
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
  mockScheme = 'light';
  mockPhone = await makeStore();
  mockSpaces = [];
  mockCards = [];
  mockRoute = undefined;
  mockPush.mockClear();
  mockSetParams.mockClear();
});

test('adding opens the new document directly in the selected Space', async () => {
  mockRoute = 'family';
  await render(<SpacesScreen />);
  await fireEvent.press(screen.getByTestId('showcase-add-button'));
  expect(screen.queryByTestId('showcase-add')).toBeNull();
  expect(mockPush).toHaveBeenLastCalledWith('/edit/new?space=family');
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
  expect(screen.getByText(strings.spaces.deleteChoice)).toBeTruthy();
  expect(await mockPhone.store.spaces.list()).toHaveLength(1);
  await fireEvent.press(screen.getByTestId('space-delete-keep'));
  expect(await mockPhone.store.spaces.list()).toEqual([]);
  expect(mockSetParams).toHaveBeenLastCalledWith({ space: 'personal' });
});

test('deleting documents with a Space requires a second confirmation', async () => {
  const space = await mockPhone.store.spaces.save(null, 'Archive', 'blue');
  const card = await mockPhone.store.create(fields({ name: 'Passport', spaceId: space.id }), images('passport'));
  mockRoute = space.id;
  await mockRefresh();
  await render(<SpacesScreen />);

  await fireEvent.press(screen.getByRole('button', { name: strings.spaces.deleteSpace }));
  await fireEvent.press(screen.getByTestId('space-delete-with-documents'));
  expect(screen.getByText(strings.spaces.confirmDeleteDocuments(1))).toBeTruthy();
  expect(await mockPhone.store.get(card.id)).not.toBeNull();

  await fireEvent.press(screen.getByTestId('confirm-cancel'));
  expect(await mockPhone.store.get(card.id)).not.toBeNull();
  await fireEvent.press(screen.getByTestId('space-delete-with-documents'));
  await fireEvent.press(screen.getByTestId('confirm-action'));
  expect(await mockPhone.store.get(card.id)).toBeNull();
  expect(await mockPhone.store.listRecentlyDeleted()).toEqual(expect.arrayContaining([expect.objectContaining({ id: card.id, spaceId: 'personal' })]));
});

test.each(['light', 'dark'] as const)('Space buttons use only text and a selected fill in %s mode', async (scheme) => {
  mockScheme = scheme;
  await render(<SpaceField value="family" onChange={jest.fn()} />);
  const family = screen.getByRole('radio', { name: 'Family' });
  const travel = screen.getByRole('radio', { name: 'Travel' });
  for (const chip of [family, travel]) {
    expect(chip.children).toHaveLength(1);
    expect(within(chip).getByText(chip.props.accessibilityLabel)).toBeTruthy();
  }
  expect(family).toBeChecked();
  expect(family).toHaveStyle({ backgroundColor: palettes[scheme].showcase.spaces.family });
  expect(travel).not.toBeChecked();
  expect(travel).toHaveStyle({ backgroundColor: palettes[scheme].glass });
  expect(family).toHaveStyle({ borderColor: palettes[scheme].accent });
  expect(travel).toHaveStyle({ borderColor: palettes[scheme].border });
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
