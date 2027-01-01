import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import SpacesScreen from '../../../app/spaces';
import { fields, images, makeStore } from '../../../test/fixtures';
import { createUndo } from '../../app/undo';
import { Card } from '../../cards/types';
import { Note } from '../../notes/noteStore';
import { strings } from '../../strings';

let mockPhone: Awaited<ReturnType<typeof makeStore>>;
let mockCards: Card[];
let mockNotes: Note[];
let mockUndo: ReturnType<typeof createUndo>;
const mockFolders: [] = [];
const mockRefresh = async () => {
  mockCards = await mockPhone.store.list();
  mockNotes = await mockPhone.notes.list();
};
jest.mock('../../share/shareCard', () => ({ shareCards: jest.fn() }));
jest.mock('../../config', () => ({ ...jest.requireActual('../../config'), NOTES_ENABLED: true }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useLocalSearchParams: () => ({ space: 'travel' }),
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), setParams: jest.fn() }),
  };
});
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({
    services: mockPhone, cards: mockCards, notes: mockNotes, folders: mockFolders, undo: mockUndo,
    refresh: mockRefresh, unlocked: true,
  }),
}));

beforeEach(async () => {
  mockPhone = await makeStore();
  mockUndo = createUndo();
  const document = await mockPhone.store.create(fields({ spaceId: 'travel', name: 'Passport', tags: ['Travel'] }), images('passport'));
  await mockPhone.notes.save('note1', { spaceId: 'travel', title: 'Booking', body: 'Call again' });
  await mockPhone.notes.setDocument('note1', document.id);
  await mockRefresh();
});
afterEach(() => mockUndo.end());

async function selectBoth() {
  await fireEvent(screen.getByTestId('space-document-card1'), 'longPress');
  await fireEvent.press(screen.getByLabelText(strings.selection.selectSection('Notes')));
}

test('mixed selection hides Share and one Undo restores the document and linked note', async () => {
  await render(<SpacesScreen />);
  await fireEvent(screen.getByTestId('space-document-card1'), 'longPress');
  expect(within(screen.getByTestId('space-selection')).getByRole('button', { name: strings.card.share })).toBeTruthy();
  await fireEvent.press(screen.getByTestId('space-note-note1'));
  const toolbar = within(screen.getByTestId('space-selection'));
  expect(toolbar.getByText('2 selected')).toBeTruthy();
  expect(toolbar.queryByRole('button', { name: strings.card.share })).toBeNull();
  await fireEvent.press(screen.getByTestId('delete-space-selection'));
  await waitFor(async () => expect(await mockPhone.notes.get('note1')).toBeNull());
  expect(await mockPhone.store.get('card1')).toBeNull();
  await fireEvent.press(await screen.findByTestId('undo-button'));
  await waitFor(async () => expect(await mockPhone.notes.get('note1')).toMatchObject({ documentId: 'card1' }));
  expect(await mockPhone.store.get('card1')).not.toBeNull();
});

test('pins and tags both selected types, then exits when the last item is deselected', async () => {
  await render(<SpacesScreen />);
  await selectBoth();
  await fireEvent.press(within(screen.getByTestId('space-selection')).getByRole('button', { name: strings.card.pin }));
  await waitFor(() => expect(screen.queryByTestId('space-selection')).toBeNull());
  expect(await mockPhone.store.get('card1')).toMatchObject({ pinned: true });
  expect(await mockPhone.notes.get('note1')).toMatchObject({ pinned: true });
  await selectBoth();
  await fireEvent.press(within(screen.getByTestId('space-selection')).getByRole('button', { name: strings.tags.add }));
  await fireEvent.press(screen.getByTestId('tag-option-Travel'));
  await fireEvent.press(screen.getByTestId('tag-sheet-apply'));
  await waitFor(() => expect(screen.queryByTestId('space-selection')).toBeNull());
  expect(await mockPhone.notes.get('note1')).toMatchObject({ tags: ['Travel'] });
  await fireEvent(screen.getByTestId('space-note-note1'), 'longPress');
  await fireEvent.press(screen.getByTestId('space-note-note1'));
  expect(screen.queryByTestId('space-selection')).toBeNull();
});

test('the Space picker moves documents and notes with one Undo', async () => {
  await render(<SpacesScreen />);
  await selectBoth();
  await fireEvent.press(within(screen.getByTestId('space-selection')).getByRole('button', { name: strings.selection.moveToSpace }));
  await fireEvent.press(screen.getByTestId('assign-space-family'));
  await fireEvent.press(screen.getByTestId('apply-selection-space'));
  expect(await screen.findByText(strings.selection.moved(2))).toBeTruthy();
  expect(await mockPhone.store.get('card1')).toMatchObject({ spaceId: 'family' });
  expect(await mockPhone.notes.get('note1')).toMatchObject({ spaceId: 'family' });
  await fireEvent.press(screen.getByTestId('undo-button'));
  await waitFor(async () => expect(await mockPhone.notes.get('note1')).toMatchObject({ spaceId: 'travel' }));
  expect(await mockPhone.store.get('card1')).toMatchObject({ spaceId: 'travel' });
});

test('rows inside a Space skip the repeated space name, and selection shows a check mark', async () => {
  await render(<SpacesScreen />);
  expect(screen.queryByText(strings.spaces.rowSpace('Travel'))).toBeNull();
  expect(screen.queryByTestId('select-mark-document:card1', { includeHiddenElements: true })).toBeNull();
  await fireEvent(screen.getByTestId('space-document-card1'), 'longPress');
  expect(screen.getByTestId('select-mark-document:card1', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByTestId('select-mark-note:note1', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByTestId('space-document-card1').props.accessibilityState).toMatchObject({ selected: true });
});
