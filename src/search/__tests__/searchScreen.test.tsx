import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import LibrarySearch from '../../../app/search';
import { makeCard } from '../../../test/fixtures';
import { strings } from '../../strings';
import { palettes } from '../../ui/theme';
import { searchSnippet } from '../librarySearch';

const mockFolders = [] as const;
const mockPush = jest.fn();
const mockCards = [
  makeCard({ id: 'pinned', name: 'Travel passport', pinned: true }),
  makeCard({ id: 'pdf', name: 'Insurance policy', pdf: { pageCount: 3, coverPage: 0 },
    readText: { front: 'Cover', back: 'Terms', pages: ['Cover', 'Terms', 'Travel coverage begins in June.'] } }),
  makeCard({ id: 'person', name: 'Travel profile', profile: { dateOfBirth: null, bloodGroup: 'O+', template: 'medical' } }),
];
const mockNotes = [{ id: 'packing', title: 'Packing list', body: 'Bring travel adapters', tags: [], documentId: null,
  pinned: true, createdAt: 1, updatedAt: 1 }];

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../app/AppProvider', () => ({ useApp: () => ({ cards: mockCards, folders: mockFolders, notes: mockNotes }) }));
jest.mock('../../hooks/useCardImage', () => ({
  useCardImage: (card?: { id: string }) => (card?.id === 'pinned' ? 'data:image/jpeg;base64,AAAA' : null),
}));
let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockScheme }));
jest.mock('../../config', () => ({ ...jest.requireActual('../../config'), NOTES_ENABLED: true }));

test('shows pinned and unpinned documents, profiles, and notes in the same list', async () => {
  await render(<LibrarySearch />);
  expect(screen.getByText(strings.librarySearch.prompt)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('library-search-input'), 'travel');
  expect(await screen.findByText('Travel passport')).toBeTruthy();
  expect(await screen.findByText(/Travel coverage begins in June/)).toBeTruthy();
  expect(screen.getByText(strings.librarySearch.profile)).toBeTruthy();
  expect(screen.getByText('Bring travel adapters')).toBeTruthy();
  await fireEvent.press(screen.getByText('Travel profile'));
  expect(mockPush).toHaveBeenLastCalledWith('/card/person');
  await fireEvent.press(screen.getByText('Packing list'));
  expect(mockPush).toHaveBeenLastCalledWith('/note-view/packing');
  await fireEvent.changeText(screen.getByTestId('library-search-input'), 'missing');
  expect(await screen.findByText(strings.librarySearch.noResults)).toBeTruthy();
});

test('snippets show the match even deep into the source text', () => {
  expect(searchSnippet(`${'Introduction '.repeat(30)}\nPolicy number Q8Z9`, 'q8z9')).toMatch(/^….*Policy number Q8Z9$/);
});

test.each(['light', 'dark'] as const)('each result shows a small preview, or a placeholder when there is none (%s)', async (scheme) => {
  mockScheme = scheme;
  mockPush.mockClear();
  const hidden = { includeHiddenElements: true };
  await render(<LibrarySearch />);
  await fireEvent.changeText(screen.getByTestId('library-search-input'), 'travel');
  await screen.findByText('Travel passport');
  const photo = screen.getByTestId('search-thumb-document:pinned', hidden);
  expect(within(photo).getByTestId('card-picture', hidden)).toBeTruthy();
  expect(within(photo).queryByTestId('search-thumb-document:pinned-placeholder', hidden)).toBeNull();
  expect(await screen.findByTestId('search-thumb-document:pdf-placeholder', hidden)).toBeTruthy();
  expect(screen.getByTestId('search-thumb-note:packing-placeholder', hidden)).toBeTruthy();
  expect(StyleSheet.flatten(photo.props.style).backgroundColor).toBe(palettes[scheme].bg);
  await fireEvent.press(screen.getByText('Travel passport'));
  expect(mockPush).toHaveBeenLastCalledWith('/card/pinned');
});
