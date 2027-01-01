import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';
import Home from '../../../app/index';
import { makeCard } from '../../../test/fixtures';
import { createUndo } from '../../app/undo';
import { Card } from '../../cards/types';
import { Note } from '../../notes/noteStore';
import { strings } from '../../strings';
import { DocumentVisit } from '../documentVisits';

// These cover notes as they work when the feature is shown (NOTES_ENABLED hides it for now).
jest.mock('../../config', () => ({ ...jest.requireActual('../../config'), NOTES_ENABLED: true }));

const mockSetAppearance = jest.fn(async () => {});
let mockCards: Card[];
let mockNotes: Note[];
let mockVisits: DocumentVisit[];
let mockRecentTags: string[];
let mockOpenImport = false;
const mockClearOpenImport = jest.fn(() => { mockOpenImport = false; });
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSetPinned = jest.fn(() => Promise.resolve());
const mockMarkUsed = jest.fn((_tag: string) => Promise.resolve());
const mockRefresh = jest.fn(() => Promise.resolve());
const mockUndo = createUndo();
const mockServices = {
  db: { getAllAsync: () => Promise.resolve(mockVisits) },
  store: { setPinned: mockSetPinned, tags: { recent: () => Promise.resolve(mockRecentTags), markUsed: mockMarkUsed } },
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
});
afterEach(() => jest.restoreAllMocks());

test('favorites use pinned thumbnails and track the selected page across a wide viewport', async () => {
  const window = Dimensions.get('window');
  jest.spyOn(Dimensions, 'get').mockReturnValue({ ...window, width: 1000 });
  mockCards = [
    makeCard({ id: 'passport', name: 'Passport', pinned: true, blurPreview: true }),
    makeCard({ id: 'insurance', name: 'Insurance', pinned: true }),
    makeCard({ id: 'gym', name: 'Gym' }),
  ];
  await render(<Home />);
  expect(screen.getAllByRole('button', { name: strings.home.addCard })).toHaveLength(1);

  const favorites = within(screen.getByTestId('showcase-favorites'));
  expect(favorites.queryByRole('button', { name: 'Gym' })).toBeNull();
  const passport = favorites.getByRole('button', { name: 'Passport' });
  expect(within(passport).getByTestId('card-picture').props.blurRadius).toBeGreaterThan(0);
  await fireEvent.press(passport);
  expect(mockPush).toHaveBeenCalledWith('/card/passport');

  const carousel = favorites.getByTestId('favorites-carousel');
  const interval = carousel.props.snapToInterval;
  const cardWidth = StyleSheet.flatten(passport.props.style).width;
  const { paddingStart, paddingEnd } = StyleSheet.flatten(carousel.props.contentContainerStyle);
  // The final card has a full snap interval and the same left inset on a tablet.
  expect(paddingStart + cardWidth + paddingEnd).toBe(568);
  await fireEvent.scroll(carousel, { nativeEvent: { contentOffset: { x: interval, y: 0 } } });
  expect(favorites.getByRole('button', { name: 'Show favorite 2' }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(favorites.getByRole('button', { name: 'Show favorite 1' }));
  expect(favorites.getByRole('button', { name: 'Show favorite 1' }).props.accessibilityState.selected).toBe(true);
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
