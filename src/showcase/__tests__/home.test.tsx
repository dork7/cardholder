import '../../../test/setupGestures';
import { act, fireEvent, render as renderScreen, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, StyleSheet } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import Home from '../../../app/index';
import { makeCard } from '../../../test/fixtures';
import { createUndo } from '../../app/undo';
import { Card } from '../../cards/types';
import { Note } from '../../notes/noteStore';
import { strings } from '../../strings';
import { palettes } from '../../ui/theme';
import { DocumentVisit } from '../documentVisits';

// These cover notes as they work when the feature is shown (NOTES_ENABLED hides it for now).
jest.mock('../../config', () => ({ ...jest.requireActual('../../config'), NOTES_ENABLED: true }));

const render = (element: React.ReactElement) => renderScreen(element, { wrapper: GestureHandlerRootView });

const mockSetAppearance = jest.fn(async () => {});
let mockCards: Card[];
let mockNotes: Note[];
let mockVisits: DocumentVisit[];
let mockRecentTags: string[];
let mockOpenImport = false;
const mockClearOpenImport = jest.fn(() => { mockOpenImport = false; });
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSetPinned = jest.fn((_id: string, _pinned: boolean) => Promise.resolve());
const mockReorderPinned = jest.fn((_ids: string[]) => Promise.resolve());
let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockScheme }));
const mockMarkUsed = jest.fn((_tag: string) => Promise.resolve());
const mockRefresh = jest.fn(() => Promise.resolve());
const mockUndo = createUndo();
const mockServices = {
  db: { getAllAsync: () => Promise.resolve(mockVisits) },
  store: { setPinned: mockSetPinned, reorderPinned: mockReorderPinned, tags: { recent: () => Promise.resolve(mockRecentTags), markUsed: mockMarkUsed } },
};

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ push: mockPush, replace: mockReplace }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({ appearance: 'light', setAppearance: mockSetAppearance, cards: mockCards, notes: mockNotes, services: mockServices, refresh: mockRefresh, undo: mockUndo,
    openImportOnReady: mockOpenImport, clearOpenImport: mockClearOpenImport }),
}));
jest.mock('../../hooks/useCardImage', () => ({ useCardImage: () => 'data:image/jpeg;base64,AA==' }));

beforeEach(() => {
  jest.clearAllMocks();
  mockCards = [];
  mockNotes = [];
  mockVisits = [];
  mockRecentTags = [];
  mockOpenImport = false;
  mockScheme = 'light';
});
afterEach(() => jest.restoreAllMocks());

const layoutGrid = async (width = 320) => {
  await fireEvent(screen.getByTestId('quick-access-grid'), 'layout', { nativeEvent: { layout: { width, height: 400, x: 0, y: 0 } } });
};

test.each(['light', 'dark'] as const)('Quick access shows the first four pins in their saved order, across Spaces (%s)', async (scheme) => {
  mockScheme = scheme;
  mockCards = [
    makeCard({ id: 'gym', name: 'Gym' }),
    makeCard({ id: 'e', name: 'Echo', pinned: true, position: 4 }),
    makeCard({ id: 'passport', name: 'Passport', pinned: true, position: 0, blurPreview: true, spaceId: 'travel' }),
    makeCard({ id: 'c', name: 'Charlie', pinned: true, position: 2, spaceId: 'family' }),
    makeCard({ id: 'b', name: 'Bravo', pinned: true, position: 1 }),
    makeCard({ id: 'd', name: 'Delta', pinned: true, position: 3, spaceId: 'home' }),
  ];
  await render(<Home />);
  await layoutGrid();
  const favorites = within(screen.getByTestId('showcase-favorites'));
  expect(StyleSheet.flatten(screen.getByTestId('quick-access-passport').props.style).backgroundColor).toBe(palettes[scheme].surface);
  expect(favorites.getAllByTestId(/^quick-access-(?!grid|view)/).map((tile) => tile.props.accessibilityLabel))
    .toEqual(['Passport', 'Bravo', 'Charlie', 'Delta']);
  expect(favorites.getByText('Travel space')).toBeTruthy();
  const passport = favorites.getByRole('button', { name: 'Passport' });
  expect(within(passport).getByTestId('card-picture').props.blurRadius).toBeGreaterThan(0);
  await fireEvent.press(passport);
  expect(mockPush).toHaveBeenCalledWith('/card/passport');

  await fireEvent.press(favorites.getByRole('button', { name: strings.home.quickAccess.viewAllLabel(5) }));
  expect(mockReplace).toHaveBeenLastCalledWith('/documents?mode=favorites');
});

test('View all is only offered when more than four documents are pinned', async () => {
  mockCards = ['a', 'b', 'c', 'd'].map((id, position) => makeCard({ id, name: id.toUpperCase(), pinned: true, position }));
  await render(<Home />);
  await layoutGrid();
  expect(screen.getAllByTestId(/^quick-access-[a-d]$/)).toHaveLength(4);
  expect(screen.queryByTestId('quick-access-view-all')).toBeNull();
});

test('dragging a tile to another slot saves the new order', async () => {
  mockCards = ['a', 'b', 'c', 'd', 'e'].map((id, position) => makeCard({ id, name: id.toUpperCase(), pinned: true, position }));
  await render(<Home />);
  await layoutGrid(320);
  await fireEvent(screen.getByTestId('quick-access-a'), 'layout', { nativeEvent: { layout: { width: 154, height: 150, x: 0, y: 0 } } });
  // From the first slot, one column across and one row down: the last tile on Home.
  await act(() => fireGestureHandler(getByGestureTestId('quick-access-drag-a'), [
    { state: State.BEGAN, translationX: 0, translationY: 0 },
    { state: State.ACTIVE, translationX: 80, translationY: 90 },
    { state: State.END, translationX: 166, translationY: 162 },
  ]));
  await waitFor(() => expect(mockReorderPinned).toHaveBeenCalledWith(['b', 'c', 'd', 'a', 'e']));
  expect(mockRefresh).toHaveBeenCalled();
  expect(screen.getAllByTestId(/^quick-access-[a-e]$/).map((tile) => tile.props.accessibilityLabel)).toEqual(['B', 'C', 'D', 'A']);
});

test('a screen reader can move a pin earlier or later, or unpin it, without dragging', async () => {
  mockCards = ['a', 'b', 'c', 'd', 'e'].map((id, position) => makeCard({ id, name: id.toUpperCase(), pinned: true, position }));
  await render(<Home />);
  await layoutGrid();
  const first = screen.getByTestId('quick-access-a');
  expect(first.props.accessibilityActions.map((a: { label: string }) => a.label)).toEqual([strings.home.quickAccess.moveLater, strings.card.unpin]);
  const fourth = screen.getByTestId('quick-access-d');
  expect(fourth.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['moveEarlier', 'moveLater', 'unpin']);
  await fireEvent(fourth, 'accessibilityAction', { nativeEvent: { actionName: 'moveLater' } });
  // The fifth pin, behind View all, comes forward onto Home.
  expect(mockReorderPinned).toHaveBeenLastCalledWith(['a', 'b', 'c', 'e', 'd']);
  await fireEvent(screen.getByTestId('quick-access-b'), 'accessibilityAction', { nativeEvent: { actionName: 'moveEarlier' } });
  expect(mockReorderPinned).toHaveBeenLastCalledWith(['b', 'a', 'c', 'e', 'd']);
  await fireEvent(screen.getByTestId('quick-access-c'), 'accessibilityAction', { nativeEvent: { actionName: 'unpin' } });
  expect(mockSetPinned).toHaveBeenCalledWith('c', false);
});

test('a failed reorder puts the tiles back and says so', async () => {
  mockReorderPinned.mockRejectedValueOnce(new Error('disk'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockCards = ['a', 'b'].map((id, position) => makeCard({ id, name: id.toUpperCase(), pinned: true, position }));
  await render(<Home />);
  await layoutGrid();
  await fireEvent(screen.getByTestId('quick-access-a'), 'accessibilityAction', { nativeEvent: { actionName: 'moveLater' } });
  await waitFor(() => expect(alert).toHaveBeenCalledWith(strings.errors.actions.reorderPins.title, strings.errors.actions.reorderPins.body));
  expect(screen.getAllByTestId(/^quick-access-[ab]$/).map((tile) => tile.props.accessibilityLabel)).toEqual(['A', 'B']);
});

test('PDF artwork stays upright and fits its preview slot', async () => {
  mockCards = [makeCard({ id: 'pdf', pinned: true, vertical: true, pdf: { pageCount: 1, coverPage: 0 } })];
  mockVisits = [{ id: 'pdf', visitedAt: Date.now() }];
  await render(<Home />);
  for (const picture of screen.getAllByTestId('card-picture')) {
    expect(picture.props.contentFit).toBe('contain');
  }
});

test('Home shows the three latest available visits and two latest notes with activity', async () => {
  const now = Date.now();
  mockCards = [
    makeCard({ id: 'a', name: 'Alpha', pinned: true }),
    makeCard({ id: 'b', name: 'Bravo' }),
    makeCard({ id: 'c', name: 'Charlie', pinned: true }),
    makeCard({ id: 'd', name: 'Delta' }),
  ];
  mockVisits = ['missing', 'b', 'd', 'c', 'a'].map((id, index) => ({ id, visitedAt: now - index * 120_000 }));
  mockNotes = ['Old note', 'New note', 'Second note'].map((title, index) => ({
    id: String(index), title, body: 'Private content', tags: [], documentId: null, pinned: false, createdAt: now - 300_000,
    updatedAt: now - [240_000, 10_000, 60_000][index],
  }));
  await render(<Home />);

  expect(screen.getAllByText(/^Opened /).map((row) => row.props.children)).toEqual([
    'Opened 2 minutes ago', 'Opened 4 minutes ago', 'Opened 6 minutes ago',
  ]);
  const pin = screen.getAllByRole('button', { name: strings.card.pin })[0];
  await fireEvent.press(pin);
  expect(mockSetPinned).toHaveBeenCalledWith('b', true);
  expect(mockRefresh).toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();

  expect(screen.getByText('Changed just now')).toBeTruthy();
  expect(screen.getByText('Changed 1 minute ago')).toBeTruthy();
  expect(screen.queryByText('Old note')).toBeNull();
  expect(screen.queryByText('Private content')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'New note' }));
  expect(mockPush).toHaveBeenLastCalledWith('/note-view/1');
});

test('a document that was just added leads Recently visited and says so', async () => {
  const now = Date.now();
  mockCards = [makeCard({ id: 'old', name: 'Old' }), makeCard({ id: 'new', name: 'New', createdAt: now })];
  mockVisits = [{ id: 'new', visitedAt: now }, { id: 'old', visitedAt: now - 120_000 }];
  await render(<Home />);
  expect(screen.getAllByText(/^(Added|Opened) /).map((row) => row.props.children)).toEqual(['Added just now', 'Opened 2 minutes ago']);
});

test('the empty dashboard offers real library, search, space and creation routes', async () => {
  await render(<Home />);
  expect(screen.getByText('Pin a document to keep it here.')).toBeTruthy();
  expect(screen.getByText(strings.home.recentEmpty)).toBeTruthy();
  expect(screen.getByText('Write a note to keep it close.')).toBeTruthy();
  expect(screen.getByText('Choose a space to add documents and notes.')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'View pinned documents' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/documents?mode=favorites');
  await fireEvent.press(screen.getByRole('button', { name: 'View recently visited' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/documents?mode=recent');
  await fireEvent.press(screen.getByRole('button', { name: 'View notes' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/notes');
  await fireEvent.press(screen.getByRole('button', { name: 'View spaces' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/spaces');
  await fireEvent.press(screen.getByTestId('browse-space-travel'));
  expect(mockReplace).toHaveBeenLastCalledWith('/spaces?space=travel');
  await fireEvent.press(screen.getByRole('button', { name: strings.librarySearch.title }));
  expect(mockPush).toHaveBeenLastCalledWith('/search');

  await fireEvent.press(screen.getByTestId('showcase-add-button'));
  expect(mockPush).toHaveBeenLastCalledWith('/edit/new');
  expect(screen.queryByTestId('showcase-add')).toBeNull();
});

test('a pending backup recovery opens Import once Home is ready', async () => {
  mockOpenImport = true;
  await render(<Home />);
  expect(mockClearOpenImport).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith('/import');
});

test('space cards tell a screen reader their name and live counts', async () => {
  mockCards = [makeCard({ id: 'a', spaceId: 'travel' }), makeCard({ id: 'b', spaceId: 'travel' })];
  mockNotes = [{ id: 'n', title: '', body: '', tags: [], documentId: null, pinned: false, createdAt: 1, updatedAt: 1, spaceId: 'travel' }];
  await render(<Home />);
  expect(screen.getByTestId('browse-space-travel').props.accessibilityLabel).toBe('Travel space, 2 documents, 1 note');
  expect(screen.getByTestId('browse-space-home').props.accessibilityLabel).toBe('Home space, 0 documents, 0 notes');
});

test('Home offers the three most recently used tags, each opening its documents', async () => {
  mockCards = [makeCard({ id: 'a', tags: ['ID', 'Travel', 'Work', 'Car & home'] })];
  mockRecentTags = ['Car & home', 'Work', 'ID', 'Travel'];
  await render(<Home />);
  expect(screen.getAllByTestId(/^(space-carousel|recent-tags)$/).map((node) => node.props.testID))
    .toEqual(['space-carousel', 'recent-tags']);
  const recent = within(screen.getByTestId('recent-tags'));
  expect(recent.getAllByRole('button').map((chip) => chip.props.accessibilityLabel)).toEqual(['Car & home', 'Work', 'ID']);
  await fireEvent.press(recent.getByRole('button', { name: 'Car & home' }));
  expect(mockReplace).toHaveBeenLastCalledWith({ pathname: '/documents', params: { tag: 'Car & home' } });
  expect(mockMarkUsed).toHaveBeenCalledWith('Car & home');
});

test('the recent tags follow the documents, and are hidden when there are none', async () => {
  mockCards = [makeCard({ id: 'a', tags: ['ID', 'Travel'] })];
  mockRecentTags = ['Travel', 'ID'];
  const view = await render(<Home />);
  expect(screen.getByRole('button', { name: 'Travel' })).toBeTruthy();

  mockCards = [makeCard({ id: 'a', tags: ['ID', 'Trips'] })];
  mockRecentTags = ['Trips', 'Travel', 'ID'];
  await act(async () => { await view.rerender(<Home />); });
  expect(screen.queryByRole('button', { name: 'Travel' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Trips' })).toBeTruthy();

  mockCards = [makeCard({ id: 'a', tags: [] })];
  await act(async () => { await view.rerender(<Home />); });
  expect(screen.queryByTestId('recent-tags')).toBeNull();
});

test('the Home header switches from Light to Dark through the saved preference', async () => {
  await render(<Home />);
  const toggle = screen.getByRole('button', { name: strings.home.appearance });
  expect(toggle.props.accessibilityValue.text).toBe('Light');
  await fireEvent.press(toggle);
  expect(mockSetAppearance).toHaveBeenCalledWith('dark');
});
