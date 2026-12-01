import { fireEvent, render, screen } from '@testing-library/react-native';
import LibrarySearch from '../../../app/search';
import { makeCard } from '../../../test/fixtures';
import { strings } from '../../strings';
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
