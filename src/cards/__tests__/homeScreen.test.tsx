import { UNDO_MS } from '../../app/undo';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, AlertButton, Dimensions, StyleSheet } from 'react-native';
import { RADIUS } from '../../ui/theme';
import { makeCard } from '../../../test/fixtures';
import { Note } from '../../notes/noteStore';
import { Folder, Person } from '../types';
import { DocumentVisit } from '../../showcase/documentVisits';
import Home from '../../../app/documents';
import { strings } from '../../strings';

jest.mock('../../ui/dialog', () => require('../../../test/dialogAsAlert').dialogAsAlert());

// These cover notes and people as they work when shown (NOTES_ENABLED / PEOPLE_ENABLED hide them for now).
jest.mock('../../config', () => ({ ...jest.requireActual('../../config'), NOTES_ENABLED: true, PEOPLE_ENABLED: true }));

let mockCards = [
  makeCard({ id: 'a', name: 'Emirates ID', tags: ['ID'] }),
  makeCard({ id: 'b', name: 'Health insurance', tags: ['Insurance'] }),
  makeCard({ id: 'c', name: 'Gym', tags: ['Membership'] }),
];

let mockNotes: Note[] = [];
let mockPeople: Person[] = [];
let mockParams: { mode?: string; tag?: string } = {};
let mockVisits: DocumentVisit[] = [];

const mockMarkUsed = jest.fn((_tag: string) => Promise.resolve());
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockShareCards = jest.fn((_store: unknown, _cards: { id: string }[]) => Promise.resolve());
jest.mock('../../share/shareCard', () => ({
  PdfUnavailableError: class extends Error {},
  shareCards: (store: unknown, cards: { id: string }[]) => mockShareCards(store, cards),
}));
jest.mock('expo-notifications', () => ({ useLastNotificationResponse: () => null }));
jest.mock('expo-quick-actions/hooks', () => ({ useQuickActionCallback: () => {} }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ push: mockPush, replace: mockReplace }),
    useLocalSearchParams: () => mockParams,
    // Home counts as focused for as long as it is mounted.
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  usePanGesture: () => ({}),
  useTapGesture: () => ({}),
  useCompetingGestures: () => ({}),
}));
const mockSetAppearance = jest.fn(() => Promise.resolve());
let mockUnlocked = false;
let mockFolders: Folder[] = [];
let mockHomeFolders = { filter: true, manage: true };
let mockLastExportAt: string | null = null;
const mockSettingsSet = jest.fn(() => Promise.resolve());
let mockHomeView: string | null = null;
let mockSeenTips: string | null = null;
let mockGallerySort: string | null = null;
let mockGalleryExpiring: string | null = null;
const mockRemove = jest.fn((_id: string) => Promise.resolve());
const mockRestore = jest.fn((_id: string) => Promise.resolve());
const mockSetPinned = jest.fn((_id: string, _pinned: boolean) => Promise.resolve());
const mockUpdate = jest.fn((_id: string, _fields: { tags?: string[] }) => Promise.resolve());
const mockRefresh = jest.fn(() => Promise.resolve());
jest.mock('../../analysis/readPhoto', () => ({ canReadText: true, readPhotoText: async (jpeg: string) => `TEXT ${jpeg}` }));
// Stable across renders, as the real provider's services are.
const mockServices = {
  db: { getAllAsync: () => Promise.resolve(mockVisits) },
  store: {
    loadImage: (id: string, side: string) => Promise.resolve(`${id}-${side}`),
    get: (id: string) => Promise.resolve(mockCards.find((c) => c.id === id) ?? null),
    moveToRecentlyDeleted: (id: string) => mockRemove(id),
    restore: (id: string) => mockRestore(id),
    setPinned: (id: string, pinned: boolean) => mockSetPinned(id, pinned),
    update: (id: string, fields: { tags?: string[] }) => mockUpdate(id, fields),
    tags: { markUsed: (tag: string) => mockMarkUsed(tag) },
    count: () => Promise.resolve(mockCards.length),
    lastChangeAt: () => Promise.resolve(1_000),
  },
  settings: {
    getNumber: (key: string) => Promise.resolve(key === 'lastExportAt' && mockLastExportAt ? Number(mockLastExportAt) : null),
    get: (key: string) =>
      Promise.resolve(
        key === 'homeView' ? mockHomeView
          : key === 'seenTips' ? mockSeenTips
          : key === 'gallerySort' ? mockGallerySort
          : key === 'galleryExpiring' ? mockGalleryExpiring
          : null,
      ),
    set: mockSettingsSet,
  },
};
let mockWarnIdShare = true;
const mockSetWarnIdShare = jest.fn((_on: boolean) => Promise.resolve());
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({
    warnIdShare: mockWarnIdShare,
    setWarnIdShare: (on: boolean) => mockSetWarnIdShare(on),
    cards: mockCards,
    notes: mockNotes,
    people: mockPeople,
    folders: mockFolders,
    unlocked: mockUnlocked,
    services: mockServices,
    openImportOnReady: false,
    clearOpenImport: () => {},
    appearance: 'system',
    setAppearance: mockSetAppearance,
    homeFolders: mockHomeFolders,
    refresh: mockRefresh,
    undo: mockUndo,
  }),
}));
const mockUndo: import('../../app/undo').Undo = jest.requireActual('../../app/undo').createUndo();

beforeEach(() => {
  mockNotes = [];
  mockPeople = [];
  mockParams = {};
  mockVisits = [];
  mockWarnIdShare = true;
  mockSetWarnIdShare.mockClear();
  mockPush.mockClear();
  mockMarkUsed.mockClear();
  mockSettingsSet.mockClear();
  mockRemove.mockClear();
  mockRestore.mockClear();
  mockShareCards.mockClear();
  mockSetPinned.mockClear();
  mockUpdate.mockClear();
  mockRefresh.mockClear();
  mockHomeView = 'list';
  // Most tests are about other things, so the gesture tips count as seen unless a test says otherwise.
  mockSeenTips = 'documents';
  mockGallerySort = null;
  mockGalleryExpiring = null;
  mockUnlocked = false;
  mockFolders = [];
  mockHomeFolders = { filter: true, manage: true };
  mockLastExportAt = String(Date.now());
});

async function withCards(cards: typeof mockCards, run: () => Promise<void>) {
  const all = mockCards;
  mockCards = cards;
  try {
    await run();
  } finally {
    mockCards = all;
  }
}

async function renderHome() {
  await render(<Home />);
}

test.each([null, 'stack', 'gallery'])('Documents opens the saved library as a list with legacy view %s', async (previousView) => {
  mockHomeView = previousView;
  await withCards([makeCard({ id: 'pin', pinned: true }), makeCard({ id: 'other' })], async () => {
    await renderHome();
    expect(await screen.findByTestId('document-list')).toBeTruthy();
    expect(screen.queryByTestId('view-gallery')).toBeNull();
    expect(screen.queryByTestId('view-list')).toBeNull();
    await fireEvent.press(screen.getByTestId('pinned-pin'));
    await fireEvent.press(screen.getByTestId('row-other'));
    expect(mockPush.mock.calls.map(([route]) => route)).toEqual(['/card/pin', '/card/other']);
    expect(mockSettingsSet).not.toHaveBeenCalledWith('homeView', expect.anything());
  });
});

test('home does not show a folder filter', async () => {
  mockFolders = [{ id: 'f1', name: 'Health', createdAt: 1 }];
  await renderHome();
  expect(screen.queryByTestId('folder-filter-choices')).toBeNull();
});

test('only tags some card has are offered, after All', async () => {
  await renderHome();
  expect(screen.getByRole('radio', { name: strings.home.allTags }).props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByRole('radio', { name: 'ID' })).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Vehicle' })).toBeNull();
});

test('filtering by a tag counts as using it; All does not', async () => {
  await render(<Home />);
  await fireEvent.press(screen.getByTestId('tag-chip-Insurance'));
  await fireEvent.press(screen.getByTestId('tag-chip-all'));
  expect(mockMarkUsed.mock.calls).toEqual([['Insurance']]);
});

test('opened from a tag on Home, the list starts filtered by it and All clears it', async () => {
  mockParams = { tag: 'insurance' };
  await render(<Home />);
  expect(screen.getByTestId('tag-chip-Insurance').props.accessibilityState.checked).toBe(true);
  expect(screen.getByText('Health insurance')).toBeTruthy();
  expect(screen.queryByText('Gym')).toBeNull();
  await fireEvent.press(screen.getByTestId('tag-chip-all'));
  expect(screen.getByText('Gym')).toBeTruthy();
});

test('with no tags on any card there is nothing to filter, so no filter is shown', async () => {
  const all = mockCards;
  mockCards = [makeCard({ id: 'a', name: 'Emirates ID', tags: [] }), makeCard({ id: 'b', name: 'Visa', tags: [] })];
  try {
    await renderHome();
    expect(screen.queryByRole('radio')).toBeNull();
  } finally {
    mockCards = all;
  }
});

test('the appearance toggle says what is on and moves to the next choice', async () => {
  await renderHome();
  const toggle = screen.getByTestId('appearance-toggle');
  expect(toggle.props.accessibilityValue).toEqual({ text: strings.home.appearances.system });
  // A 48 dp circle like the search and settings buttons beside it, not a rounded square.
  expect(StyleSheet.flatten(toggle.props.style)).toMatchObject({ width: 48, height: 48, borderRadius: RADIUS.pill });
  await fireEvent.press(toggle);
  expect(mockSetAppearance).toHaveBeenCalledWith('light');
});

test('document search settles after 250 ms, finds Details (.md), and cancels stale searches', async () => {
  jest.useFakeTimers();
  mockHomeView = 'list';
  try {
    await withCards([
      makeCard({ id: 'title', name: 'Acme policy' }),
      makeCard({ id: 'details', name: 'Insurance', readText: { front: 'Employer: ACME LLC', back: '' } }),
      makeCard({ id: 'other', name: 'Gym' }),
    ], async () => {
      await render(<Home />);
      await act(async () => fireEvent.changeText(screen.getByTestId('search'), 'acme'));
      expect(screen.getByTestId('row-title')).toBeTruthy();
      expect(screen.getByTestId('row-details')).toBeTruthy();
      await act(async () => jest.advanceTimersByTime(249));
      expect(screen.getByTestId('row-other')).toBeTruthy();
      await act(async () => { jest.advanceTimersByTime(1); await Promise.resolve(); });
      expect(screen.queryByTestId('row-other')).toBeNull();
      await act(async () => { jest.advanceTimersByTime(1); await Promise.resolve(); });
      expect(screen.getByTestId('row-details')).toBeTruthy();

      await act(async () => fireEvent.changeText(screen.getByTestId('search'), 'missing'));
      await act(async () => fireEvent.changeText(screen.getByTestId('search'), 'gym'));
      await act(async () => { jest.advanceTimersByTime(251); await Promise.resolve(); });
      expect(screen.getByTestId('row-other')).toBeTruthy();
      expect(screen.queryByTestId('row-details')).toBeNull();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: strings.home.clearSearch })));
      expect(screen.getByTestId('row-details')).toBeTruthy();
    });
  } finally {
    jest.useRealTimers();
  }
});

test('adding opens the editor directly', async () => {
  await renderHome();
  await fireEvent.press(screen.getByTestId('add-card'));
  expect(screen.queryByTestId('showcase-add')).toBeNull();
  expect(mockPush).toHaveBeenLastCalledWith('/edit/new');
});

const fullWallet = () => Array.from({ length: 10 }, (_, i) => makeCard({ id: `c${i}`, name: `Card ${i}` }));

test('adding an eleventh document opens the editor', async () => {
  await withCards(fullWallet(), async () => {
    await renderHome();
    await fireEvent.press(screen.getByTestId('add-card'));
    expect(mockPush).toHaveBeenLastCalledWith('/edit/new');
  });
});

test('there is no backup banner on the home screen, even before the first backup', async () => {
  mockLastExportAt = null;
  await renderHome();
  await act(async () => {});
  expect(screen.queryByText('Back up your cards')).toBeNull();
  expect(screen.queryByTestId('backup-banner')).toBeNull();
});

test('settings opens from the header', async () => {
  await renderHome();
  await fireEvent.press(screen.getByRole('button', { name: strings.home.settings }));
  expect(mockPush).toHaveBeenLastCalledWith('/settings');
});

test('with no cards, home shows the empty state without search or filters', async () => {
  await withCards([], async () => {
    await renderHome();
    expect(screen.getByTestId('empty-state')).toBeTruthy();
    expect(screen.getByText(strings.home.emptyTitle)).toBeTruthy();
    expect(screen.queryByTestId('search')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});

test('the empty state names the + button that is there, and sends no one to another app (#98)', async () => {
  await withCards([], async () => {
    await renderHome();
    const hint = screen.getByText(strings.home.emptyHint);
    expect(hint.props.children).toContain('+ button');
    expect(hint.props.children).not.toMatch(/camera app|Add image/);
  });
});

test('pinned cards appear on the home page, stay put while searching, and open on tap', async () => {
  await withCards(
    [
      makeCard({ id: 'a', name: 'Emirates ID', tags: ['ID'], pinned: true }),
      makeCard({ id: 'b', name: 'Gym', tags: ['Membership'] }),
    ],
    async () => {
      await renderHome();
      expect(screen.getByTestId('pinned-a')).toBeTruthy();
      expect(screen.queryByTestId('pinned-b')).toBeNull();
      await fireEvent.changeText(screen.getByTestId('search'), 'gym');
      expect(screen.getByTestId('pinned-a')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('pinned-a'));
      expect(mockPush).toHaveBeenCalledWith('/card/a');
    },
  );
});

test('nothing pinned, no pinned section', async () => {
  mockHomeView = 'list';
  await withCards([makeCard({ id: 'new', name: 'New document' })], async () => {
    await render(<Home />);
    expect(screen.queryByTestId('pinned-section')).toBeNull();
    expect(screen.getByTestId('row-new')).toBeTruthy();
  });
});

describe('document library (the default view)', () => {
  const cards = [
    makeCard({ id: 'a', name: 'Emirates ID', tags: ['ID'], pinned: true }),
    makeCard({ id: 'b', name: 'Gym', tags: ['Membership'] }),
    makeCard({ id: 'c', name: 'Car insurance', tags: ['Insurance'] }),
  ];
  beforeEach(() => {
    mockHomeView = null;
  });

  test('shows the subtitle, pinned panels and every other document with a count, as headings', async () => {
    await withCards(cards, async () => {
      await render(<Home />);
      expect(screen.getByText(strings.home.subtitle)).toBeTruthy();
      expect(screen.getByRole('header', { name: strings.home.pinnedForQuickAccess })).toBeTruthy();
      expect(screen.getByRole('header', { name: strings.home.allDocuments })).toBeTruthy();
      expect(screen.getByText(strings.home.documentCount(3))).toBeTruthy();
      expect(screen.getByTestId('pinned-a')).toBeTruthy();
      expect(screen.getByTestId('row-b')).toBeTruthy();
      expect(screen.queryByTestId('row-a')).toBeNull();
      await fireEvent.press(screen.getByTestId('row-b'));
      expect(mockPush).toHaveBeenCalledWith('/card/b');
    });
  });

  test('the All documents count includes a sole pinned document', async () => {
    await withCards([makeCard({ id: 'only', pinned: true })], async () => {
      await render(<Home />);
      expect(screen.getByText(strings.home.documentCount(1))).toBeTruthy();
      expect(screen.queryByText(strings.home.documentCount(0))).toBeNull();
    });
  });

  test('tag chips sit above the list and narrow it; search keeps pinned panels in place', async () => {
    await withCards(cards, async () => {
      await render(<Home />);
      await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Insurance' })));
      expect(screen.getByTestId('row-c')).toBeTruthy();
      expect(screen.queryByTestId('row-b')).toBeNull();
      expect(screen.getByText(strings.home.documentCount(2))).toBeTruthy();
      expect(screen.getByTestId('pinned-a')).toBeTruthy();
    });
  });

  test('the person filter narrows both pinned documents and the rest of the list', async () => {
    mockPeople = [{ id: 'person', name: 'Alex', createdAt: 1 }];
    await withCards([
      makeCard({ id: 'mine', pinned: true, personId: 'person' }),
      makeCard({ id: 'other-pin', pinned: true }),
      makeCard({ id: 'my-row', personId: 'person' }),
      makeCard({ id: 'other-row' }),
    ], async () => {
      await renderHome();
      await fireEvent.press(screen.getByRole('radio', { name: 'Alex' }));
      expect(screen.getByTestId('pinned-mine')).toBeTruthy();
      expect(screen.getByTestId('row-my-row')).toBeTruthy();
      expect(screen.queryByTestId('pinned-other-pin')).toBeNull();
      expect(screen.queryByTestId('row-other-row')).toBeNull();
    });
  });

  test('Recently visited opens saved documents in visit order and honors the tag filter', async () => {
    mockParams = { mode: 'recent' };
    mockVisits = [
      { id: 'missing', visitedAt: 30 },
      { id: 'c', visitedAt: 20 },
      { id: 'a', visitedAt: 10 },
    ];
    await renderHome();
    expect(screen.getAllByTestId(/^row-/).map((row) => row.props.testID)).toEqual(['row-c', 'row-a']);
    expect(screen.getByTestId('row-c').props.accessibilityLabel).toMatch(/^Open Gym, Opened /);
    expect(screen.queryByTestId('row-b')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'ID' }));
    expect(screen.queryByTestId('row-c')).toBeNull();
    await fireEvent.press(screen.getByTestId('row-a'));
    expect(mockPush).toHaveBeenCalledWith('/card/a');
  });

  test('Recently visited waits for visits instead of saying there are none', async () => {
    mockParams = { mode: 'recent' };
    let finish!: (visits: DocumentVisit[]) => void;
    const getAllAsync = jest.spyOn(mockServices.db, 'getAllAsync').mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await renderHome();
    expect(screen.getByText(strings.home.recentLoading)).toBeTruthy();
    expect(screen.queryByText(strings.home.recentEmpty)).toBeNull();
    await act(async () => finish([{ id: 'b', visitedAt: 10 }]));
    expect(screen.queryByText(strings.home.recentLoading)).toBeNull();
    expect(screen.getByTestId('row-b')).toBeTruthy();
    getAllAsync.mockRestore();
  });

  test('Recently visited keeps its order but offers Expiring soon and selection', async () => {
    mockParams = { mode: 'recent' };
    mockVisits = [{ id: 'c', visitedAt: 20 }, { id: 'a', visitedAt: 10 }];
    await withCards([
      makeCard({ id: 'a', name: 'Alpha', expiresOn: '2000-01-01' }),
      makeCard({ id: 'c', name: 'Charlie' }),
    ], async () => {
      await renderHome();
      expect(screen.getByTestId('sort-chip').props.accessibilityLabel).toBe(strings.home.sortChip(strings.home.sortRecent));
      await act(async () => fireEvent.press(screen.getByTestId('sort-chip')));
      expect(screen.queryByTestId('sort-name')).toBeNull();
      await act(async () => fireEvent.press(screen.getByTestId('filter-expiring')));
      expect(screen.getAllByTestId(/^row-/).map((row) => row.props.testID)).toEqual(['row-a']);
      await act(async () => fireEvent(screen.getByTestId('row-a'), 'longPress'));
      expect(screen.getByText(strings.home.selected(1))).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByTestId('selection-pin')));
      expect(mockSetPinned).toHaveBeenCalledWith('a', true);
    });
  });

  test('Favorites lists only pinned documents in the chosen order, with selection and batch actions', async () => {
    mockParams = { mode: 'favorites' };
    mockGallerySort = 'name';
    await withCards([
      makeCard({ id: 'z', name: 'Zulu', pinned: true, createdAt: 3 }),
      makeCard({ id: 'm', name: 'Mike', pinned: true, createdAt: 1 }),
      makeCard({ id: 'x', name: 'X-ray', createdAt: 2 }),
    ], async () => {
      await renderHome();
      expect(screen.getAllByTestId(/^row-/).map((row) => row.props.testID)).toEqual(['row-m', 'row-z']);
      await act(async () => fireEvent.press(screen.getByTestId('sort-chip')));
      await act(async () => fireEvent.press(screen.getByTestId('sort-added')));
      expect(screen.getAllByTestId(/^row-/).map((row) => row.props.testID)).toEqual(['row-z', 'row-m']);
      await act(async () => fireEvent.press(screen.getByTestId('sort-close')));
      await act(async () => fireEvent(screen.getByTestId('row-z'), 'longPress'));
      await act(async () => fireEvent.press(screen.getByTestId('row-m')));
      expect(screen.getByText(strings.home.selected(2))).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByTestId('selection-pin')));
      expect(mockSetPinned.mock.calls).toEqual(expect.arrayContaining([['z', false], ['m', false]]));
    });
  });

  test('Favorites says so when nothing is pinned', async () => {
    mockParams = { mode: 'favorites' };
    await renderHome();
    expect(screen.getByText(strings.home.favoritesEmpty)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: strings.home.showAll }));
    expect(mockReplace).toHaveBeenCalledWith('/documents');
  });

  test('the tab bar marks Documents as the current tab and + adds a document', async () => {
    await render(<Home />);
    expect(screen.getByTestId('tab-documents').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('tab-notes').props.accessibilityState).toEqual({ selected: false });
    await fireEvent.press(screen.getByTestId('add-card'));
    expect(mockPush).toHaveBeenCalledWith('/edit/new');
  });
});

describe('document list actions', () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => alert.mockRestore());
  // Presses the button labelled `text` in the alert that was just shown.
  const answer = async (text: string) => {
    const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
    await act(async () => buttons.find((b) => b.text === text)?.onPress?.());
  };
  test('a tap opens the card', async () => {
    await renderHome();
    await fireEvent.press(screen.getByTestId('row-b'));
    expect(mockPush).toHaveBeenLastCalledWith('/card/b');
  });

  test('a long-press starts selecting; then taps add and remove cards', async () => {
    await renderHome();
    expect(screen.queryByTestId('selection-bar')).toBeNull();
    await act(async () => fireEvent(screen.getByTestId('row-a'), 'longPress'));
    expect(screen.getByText(strings.home.selected(1))).toBeTruthy();
    for (const [id, caption] of [
      ['selection-pin', strings.home.pinCaption],
      ['selection-tags', strings.home.tagCaption],
      ['selection-recreate', strings.home.readAgainCaption],
      ['selection-share', strings.home.shareCaption],
      ['selection-delete', strings.home.deleteCaption],
    ]) expect(within(screen.getByTestId(id)).getByText(caption)).toBeTruthy();
    expect(screen.queryByTestId('add-card')).toBeNull();

    await act(async () => fireEvent.press(screen.getByTestId('row-c')));
    expect(screen.getByText(strings.home.selected(2))).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByTestId('row-a')));
    expect(screen.getByText(strings.home.selected(1))).toBeTruthy();

    await act(async () => fireEvent.press(screen.getByTestId('selection-cancel')));
    expect(screen.queryByTestId('selection-bar')).toBeNull();
    expect(screen.getByTestId('add-card')).toBeTruthy();
  });

  test('a screen reader can start selecting from the actions menu instead of a long-press', async () => {
    await renderHome();
    const tile = screen.getByTestId('row-a');
    expect(tile.props.accessibilityActions).toEqual([{ name: 'select', label: strings.home.selectAction }]);
    await act(async () => fireEvent(tile, 'accessibilityAction', { nativeEvent: { actionName: 'select' } }));
    expect(screen.getByText(strings.home.selected(1))).toBeTruthy();
    // While selecting, a tap is the way to add or remove a card, so the action goes.
    expect(screen.getByTestId('row-a').props.accessibilityActions).toBeUndefined();
  });

  describe('deleting a selection', () => {
    afterEach(() => act(() => mockUndo.end()));

    test('deletes the selected documents at once, with no dialog, and ends selection', async () => {
      await renderHome();
      await act(async () => fireEvent(screen.getByTestId('row-a'), 'longPress'));
      await act(async () => fireEvent.press(screen.getByTestId('row-c')));
      await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
      expect(alert).not.toHaveBeenCalled();
      expect(mockRemove.mock.calls.map(([id]) => id).sort()).toEqual(['a', 'c']);
      expect(mockRefresh).toHaveBeenCalled();
      expect(screen.queryByTestId('selection-bar')).toBeNull();
    });

    test('the Undo bar counts them, and one Undo restores every one', async () => {
      await renderHome();
      await act(async () => fireEvent(screen.getByTestId('row-a'), 'longPress'));
      await act(async () => fireEvent.press(screen.getByTestId('row-c')));
      await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
      expect(screen.getByTestId('undo-bar')).toHaveStyle({ position: 'absolute', top: 0, start: 0, end: 0 });
      expect(within(screen.getByTestId('undo-bar')).getByText('Deleted 2 documents')).toBeTruthy();
      mockRefresh.mockClear();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: strings.undo.undo })));
      expect(mockRestore.mock.calls.map(([id]) => id).sort()).toEqual(['a', 'c']);
      expect(mockRefresh).toHaveBeenCalled();
      expect(screen.queryByTestId('undo-bar')).toBeNull();
    });

    test('after 8 seconds the delete is final: the bar goes and nothing is restored', async () => {
      jest.useFakeTimers();
      try {
        await renderHome();
        await act(async () => fireEvent(screen.getByTestId('row-b'), 'longPress'));
        await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
        expect(screen.getByTestId('undo-bar')).toBeTruthy();
        await act(() => jest.advanceTimersByTime(UNDO_MS));
        expect(screen.queryByTestId('undo-bar')).toBeNull();
        expect(mockRestore).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    test('a later removal replaces the offer, so Undo can only bring back the later one', async () => {
      await renderHome();
      await select('a', 'b');
      await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
      await select('c');
      await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
      expect(within(screen.getByTestId('undo-bar')).getByText('Deleted Gym')).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: strings.undo.undo })));
      expect(mockRestore.mock.calls.map(([id]) => id)).toEqual(['c']);
    });

    test('documents that fail to delete are counted, and Undo offers only the rest', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockRemove.mockImplementation((id: string) => (id === 'a' ? Promise.reject(new Error('disk')) : Promise.resolve()));
      try {
        await renderHome();
        await select('a', 'b', 'c');
        await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
        const { title, body } = strings.errors.deleteMany(1);
        expect(alert).toHaveBeenCalledWith(title, body);
        expect(title).toBe("Couldn't delete 1 document");
        expect(within(screen.getByTestId('undo-bar')).getByText('Deleted 2 documents')).toBeTruthy();
        await act(async () => fireEvent.press(screen.getByRole('button', { name: strings.undo.undo })));
        expect(mockRestore.mock.calls.map(([id]) => id).sort()).toEqual(['b', 'c']);
      } finally {
        mockRemove.mockImplementation(() => Promise.resolve());
        warn.mockRestore();
      }
    });

    test('when none can be deleted there is nothing to undo', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockRemove.mockImplementation(() => Promise.reject(new Error('disk')));
      try {
        await renderHome();
        await select('a');
        await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
        expect(alert).toHaveBeenCalledWith(strings.errors.deleteMany(1).title, strings.errors.deleteMany(1).body);
        expect(screen.queryByTestId('undo-bar')).toBeNull();
      } finally {
        mockRemove.mockImplementation(() => Promise.resolve());
        warn.mockRestore();
      }
    });

    test('an Undo that cannot restore every document says so', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockRestore.mockImplementation((id: string) => (id === 'a' ? Promise.reject(new Error('disk')) : Promise.resolve()));
      try {
        await renderHome();
        await select('a', 'c');
        await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
        await act(async () => fireEvent.press(screen.getByRole('button', { name: strings.undo.undo })));
        expect(mockRestore.mock.calls.map(([id]) => id).sort()).toEqual(['a', 'c']);
        expect(alert).toHaveBeenCalledWith(strings.errors.actions.undo.title, strings.errors.actions.undo.body);
      } finally {
        mockRestore.mockImplementation(() => Promise.resolve());
        warn.mockRestore();
      }
    });
  });

  test('a filter that hides a selected card leaves it out of the delete', async () => {
    await renderHome();
    await act(async () => fireEvent(screen.getByTestId('row-a'), 'longPress'));
    await act(async () => fireEvent.press(screen.getByTestId('row-b')));
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Insurance' })));
    expect(screen.getByText(strings.home.selected(1))).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
    expect(mockRemove.mock.calls.map(([id]) => id)).toEqual(['b']);
    await act(() => mockUndo.end());
  });

  // The list's documents, in the order shown.
  const rowOrder = () => screen.getAllByTestId(/^row-/).map((el) => el.props.testID.slice('row-'.length));
  const documentTestId = (id: string) => `${mockCards.find((card) => card.id === id)?.pinned ? 'pinned' : 'row'}-${id}`;
  const select = async (...ids: string[]) => {
    await act(async () => fireEvent(screen.getByTestId(documentTestId(ids[0])), 'longPress'));
    for (const id of ids.slice(1)) await act(async () => fireEvent.press(screen.getByTestId(documentTestId(id))));
  };

  test('one Sort chip replaces the row of sort chips', async () => {
    await renderHome();
    expect(screen.getByRole('button', { name: strings.home.sortChip(strings.home.sortName) })).toBeTruthy();
    expect(screen.queryByTestId('sort-expiry')).toBeNull();
    expect(screen.queryByTestId('filter-expiring')).toBeNull();
  });

  test('the Sort sheet offers the order as radios and Expiring soon as a checkbox', async () => {
    await renderHome();
    await act(async () => fireEvent.press(screen.getByTestId('sort-chip')));
    const sheet = within(screen.getByTestId('sort-sheet'));
    expect(sheet.getByRole('radio', { name: strings.home.sortName }).props.accessibilityState).toEqual({ checked: true });
    expect(sheet.getByRole('radio', { name: strings.home.sortExpiry }).props.accessibilityState).toEqual({ checked: false });
    expect(sheet.getByRole('radio', { name: strings.home.sortAdded })).toBeTruthy();
    expect(sheet.getByRole('checkbox', { name: strings.home.expiringSoon }).props.accessibilityState).toEqual({ checked: false });
    await act(async () => fireEvent.press(sheet.getByRole('checkbox', { name: strings.home.expiringSoon })));
    expect(sheet.getByRole('checkbox', { name: strings.home.expiringSoon }).props.accessibilityState).toEqual({ checked: true });
    await act(async () => fireEvent.press(screen.getByTestId('sort-close')));
    expect(screen.queryByTestId('sort-sheet')).toBeNull();
    expect(screen.getByTestId('sort-chip')).toHaveTextContent(strings.home.sortChip(strings.home.sortName));
    expect(screen.getByTestId('sort-chip').props.accessibilityHint).toContain(`${strings.home.expiringSoon}: on`);
  });

  test('sorts by name, expiry or newest, and remembers the choice', async () => {
    await withCards(
      [
        makeCard({ id: 'a', name: 'Alpha', expiresOn: '2030-01-01', createdAt: 1 }),
        makeCard({ id: 'b', name: 'Bravo', expiresOn: '2028-01-01', createdAt: 3 }),
        makeCard({ id: 'c', name: 'Charlie', expiresOn: null, createdAt: 2 }),
      ],
      async () => {
        await renderHome();
        expect(rowOrder()).toEqual(['a', 'b', 'c']);
        expect(screen.getByTestId('sort-chip').props.accessibilityLabel).toBe(strings.home.sortChip(strings.home.sortName));
        expect(screen.queryByTestId('sort-expiry')).toBeNull();
        await act(async () => fireEvent.press(screen.getByTestId('sort-chip')));
        expect(screen.getByTestId('sort-sheet')).toBeTruthy();
        expect(screen.getByRole('radio', { name: strings.home.sortName }).props.accessibilityState).toEqual({ checked: true });
        await act(async () => fireEvent.press(screen.getByTestId('sort-expiry')));
        expect(rowOrder()).toEqual(['b', 'a', 'c']);
        expect(mockSettingsSet).toHaveBeenLastCalledWith('gallerySort', 'expiry');
        expect(screen.getByTestId('sort-chip').props.accessibilityLabel).toBe(strings.home.sortChip(strings.home.sortExpiry));
        await act(async () => fireEvent.press(screen.getByTestId('sort-added')));
        expect(rowOrder()).toEqual(['b', 'c', 'a']);
        await act(async () => fireEvent.press(screen.getByTestId('sort-close')));
        expect(screen.queryByTestId('sort-sheet')).toBeNull();
      },
    );
  });

  test('restores the saved order and Expiring soon filter', async () => {
    mockHomeView = 'gallery';
    mockGallerySort = 'expiry';
    mockGalleryExpiring = 'on';
    await render(<Home />);
    expect(await screen.findByTestId('sort-chip')).toBeTruthy();
    expect(screen.getByTestId('sort-chip').props.accessibilityLabel).toBe(strings.home.sortChip(strings.home.sortExpiry));
    await act(async () => fireEvent.press(screen.getByTestId('sort-chip')));
    expect(screen.getByRole('radio', { name: strings.home.sortExpiry }).props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByRole('checkbox', { name: strings.home.expiringSoon }).props.accessibilityState).toEqual({ checked: true });
  });

  test('"Expiring soon" shows only cards that are expired or due within the reminder window', async () => {
    const inDays = (days: number) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    await withCards(
      [
        makeCard({ id: 'soon', name: 'Soon', expiresOn: inDays(5) }),
        makeCard({ id: 'late', name: 'Later', expiresOn: inDays(200) }),
        makeCard({ id: 'gone', name: 'Gone', expiresOn: inDays(-3) }),
        makeCard({ id: 'none', name: 'None' }),
      ],
      async () => {
        await renderHome();
        await act(async () => fireEvent.press(screen.getByTestId('sort-chip')));
        await act(async () => fireEvent.press(screen.getByTestId('filter-expiring')));
        expect(rowOrder()).toEqual(['gone', 'soon']);
        expect(mockSettingsSet).toHaveBeenLastCalledWith('galleryExpiring', 'on');
        await act(async () => fireEvent.press(screen.getByTestId('filter-expiring')));
        expect(rowOrder()).toHaveLength(4);
      },
    );
  });

  test('says so when nothing is expiring soon', async () => {
    await renderHome();
    await act(async () => fireEvent.press(screen.getByTestId('sort-chip')));
    await act(async () => fireEvent.press(screen.getByTestId('filter-expiring')));
    expect(screen.getByText(strings.home.noneExpiring(30))).toBeTruthy();
  });

  test('every selection-bar action has a word under its icon, and keeps its full name for screen readers', async () => {
    await renderHome();
    await select('a');
    const captions: [string, string, string][] = [
      ['selection-pin', 'Pin', strings.home.pinSelected],
      ['selection-tags', 'Tag', strings.home.tagSelected],
      ['selection-recreate', 'Read again', strings.recreate.button],
      ['selection-share', 'Share', strings.home.shareSelected],
      ['selection-delete', 'Delete', strings.home.deleteSelected],
    ];
    for (const [id, caption, label] of captions) {
      expect(within(screen.getByTestId(id)).getByText(caption)).toBeTruthy();
      expect(screen.getByTestId(id).props.accessibilityLabel).toBe(label);
    }
  });

  test('the pin caption reads Unpin when every selected card is pinned', async () => {
    await withCards([makeCard({ id: 'p', name: 'Pinned', pinned: true })], async () => {
      await renderHome();
      await select('p');
      expect(within(screen.getByTestId('selection-pin')).getByText('Unpin')).toBeTruthy();
    });
  });

  test('pins the selected cards; when all are pinned, the same button unpins them', async () => {
    await renderHome();
    await select('a', 'c');
    expect(screen.getByRole('button', { name: strings.home.pinSelected })).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId('selection-pin')));
    expect(mockSetPinned.mock.calls).toEqual([
      ['a', true],
      ['c', true],
    ]);
    expect(mockRefresh).toHaveBeenCalled();
    expect(screen.queryByTestId('selection-bar')).toBeNull();
  });

  test('offers Unpin when every selected card is pinned', async () => {
    await withCards([makeCard({ id: 'p', name: 'Pinned', pinned: true }), makeCard({ id: 'q', name: 'Other' })], async () => {
      await renderHome();
      await select('p');
      await act(async () => fireEvent.press(screen.getByRole('button', { name: strings.home.unpinSelected })));
      expect(mockSetPinned).toHaveBeenCalledWith('p', false);
    });
  });

  test('adds the tags chosen to every selected card, leaving the rest', async () => {
    await renderHome();
    await select('a', 'c');
    await act(async () => fireEvent.press(screen.getByTestId('selection-tags')));
    expect(screen.getByText(strings.home.tagTo(2))).toBeTruthy();
    await act(async () => fireEvent.changeText(screen.getByTestId('tag-input'), 'Work'));
    await act(async () => fireEvent.press(screen.getByTestId('tag-input-add')));
    await act(async () => fireEvent.changeText(screen.getByTestId('tag-input'), 'Family'));
    await act(async () => fireEvent.press(screen.getByTestId('tag-input-add')));
    await act(async () => fireEvent.press(screen.getByTestId('tag-sheet-apply')));
    expect(mockUpdate.mock.calls.map(([id, f]) => [id, f.tags])).toEqual([
      ['a', ['ID', 'Work', 'Family']],
      ['c', ['Membership', 'Work', 'Family']],
    ]);
    expect(screen.queryByTestId('selection-bar')).toBeNull();
  });

  test('Recreate .md reads each selected document again, then says so', async () => {
    await renderHome();
    await select('a', 'c');
    await act(async () => fireEvent.press(screen.getByTestId('selection-recreate')));
    expect(mockUpdate.mock.calls.map(([id, f]) => [id, (f as unknown as { readText: unknown }).readText])).toEqual([
      ['a', { front: 'TEXT a-front', back: '' }],
      ['c', { front: 'TEXT c-front', back: '' }],
    ]);
    expect(alert).toHaveBeenCalledWith(strings.recreate.button, strings.recreate.doneMany(2));
    expect(screen.queryByTestId('selection-bar')).toBeNull();
  });

  test('shares the selected cards together, in the order shown, and keeps the selection', async () => {
    await renderHome();
    await select('c', 'b');
    await act(async () => fireEvent.press(screen.getByTestId('selection-share')));
    // Gym and Health insurance: no ID, so no warning first.
    expect(alert).not.toHaveBeenCalled();
    expect(mockShareCards.mock.calls[0][1].map((c) => c.id)).toEqual(['c', 'b']);
    expect(screen.getByTestId('selection-bar')).toBeTruthy();
  });

  test('asks first when an ID is among them', async () => {
    await renderHome();
    await select('a', 'b');
    await act(async () => fireEvent.press(screen.getByTestId('selection-share')));
    expect(alert).toHaveBeenCalledWith(strings.home.shareIdsTitle, strings.home.shareIdsBody, expect.any(Array));
    expect(mockShareCards).not.toHaveBeenCalled();
    await answer(strings.idShare.share);
    expect(mockShareCards.mock.calls[0][1].map((c) => c.id)).toEqual(['a', 'b']);
  });

  test('a selected profile can be pinned, tagged, shared with a warning, and deleted', async () => {
    await withCards([makeCard({ id: 'profile', name: 'Sara', profile: { dateOfBirth: null, bloodGroup: 'unknown', template: 'medical' } })], async () => {
      await renderHome();
      await select('profile');
      await act(async () => fireEvent.press(screen.getByTestId('selection-pin')));
      expect(mockSetPinned).toHaveBeenCalledWith('profile', true);
      await select('profile');
      await act(async () => fireEvent.press(screen.getByTestId('selection-tags')));
      await act(async () => fireEvent.changeText(screen.getByTestId('tag-input'), 'Family'));
      await act(async () => fireEvent.press(screen.getByTestId('tag-input-add')));
      await act(async () => fireEvent.press(screen.getByTestId('tag-sheet-apply')));
      expect(mockUpdate).toHaveBeenCalledWith('profile', expect.objectContaining({ tags: ['Family'] }));
      await select('profile');
      await act(async () => fireEvent.press(screen.getByTestId('selection-share')));
      expect(alert).toHaveBeenCalledWith(strings.profiles.shareTitle, strings.profiles.shareBody, expect.any(Array));
      expect(mockShareCards).not.toHaveBeenCalled();
      await answer(strings.idShare.share);
      expect(mockShareCards.mock.calls[0][1].map((c) => c.id)).toEqual(['profile']);
      await act(async () => fireEvent.press(screen.getByTestId('selection-delete')));
      expect(mockRemove).toHaveBeenCalledWith('profile');
      await act(() => mockUndo.end());
    });
  });

  test("Don't ask again shares the selection and turns the ID warning off", async () => {
    await renderHome();
    await select('a', 'b');
    await act(async () => fireEvent.press(screen.getByTestId('selection-share')));
    await answer(strings.idShare.dontAskAgain);
    expect(mockSetWarnIdShare).toHaveBeenCalledWith(false);
    expect(mockShareCards.mock.calls[0][1].map((c) => c.id)).toEqual(['a', 'b']);
  });

  test('with the ID warning off, a selection with an ID shares without asking', async () => {
    mockWarnIdShare = false;
    await renderHome();
    await select('a', 'b');
    await act(async () => fireEvent.press(screen.getByTestId('selection-share')));
    expect(alert).not.toHaveBeenCalled();
    expect(mockShareCards.mock.calls[0][1].map((c) => c.id)).toEqual(['a', 'b']);
  });
});

test('adding past ten documents needs no unlock', async () => {
  await withCards(fullWallet(), async () => {
    await renderHome();
    await fireEvent.press(screen.getByTestId('add-card'));
    expect(mockPush).toHaveBeenLastCalledWith('/edit/new');
  });
});

describe('document selection tips', () => {
  test('the Documents list shows a tip on selecting', async () => {
    mockSeenTips = null;
    await renderHome();
    expect(await screen.findByText(strings.home.selectionTip)).toBeTruthy();
  });

  test('dismissing the selection tip hides it for good', async () => {
    mockSeenTips = null;
    await renderHome();
    await act(async () => fireEvent.press(await screen.findByRole('button', { name: strings.home.dismissTip })));
    expect(screen.queryByText(strings.home.selectionTip)).toBeNull();
    expect(mockSettingsSet).toHaveBeenCalledWith('seenTips', expect.stringMatching(/(^|,)documents(,|$)/));
  });

  test('selecting with a long-press hides the selection tip for good', async () => {
    mockSeenTips = null;
    await renderHome();
    await screen.findByText(strings.home.selectionTip);
    await act(async () => fireEvent(screen.getByTestId('row-a'), 'longPress'));
    await act(async () => fireEvent.press(screen.getByTestId('selection-cancel')));
    expect(screen.queryByText(strings.home.selectionTip)).toBeNull();
    expect(mockSettingsSet).toHaveBeenCalledWith('seenTips', expect.stringMatching(/(^|,)documents(,|$)/));
  });

  test('a selection tip seen before a restart stays hidden', async () => {
    mockSeenTips = 'documents.read,documents';
    await renderHome();
    await act(async () => {});
    expect(screen.queryByText(strings.home.selectionTip)).toBeNull();
  });
});

describe('Undo bar', () => {
  afterEach(() => act(() => mockUndo.end()));

  test('nothing removed, no Undo bar', async () => {
    await render(<Home />);
    expect(screen.queryByTestId('undo-bar')).toBeNull();
  });

  test('a narrow screen lets long deletion messages wrap beside Undo', async () => {
    const window = Dimensions.get('window');
    const dimensions = jest.spyOn(Dimensions, 'get').mockReturnValue({ ...window, width: 320 });
    try {
      const message = 'Deleted Family travel insurance certificate and renewal paperwork';
      const undo = jest.fn(async () => {});
      await render(<Home />);
      await act(() => mockUndo.offer({ message, undo }));
      const bar = within(screen.getByTestId('undo-bar'));
      expect(bar.getByText(message).props.numberOfLines).toBeUndefined();
      expect(bar.getByText(message)).toHaveStyle({ flex: 1 });
      await fireEvent.press(bar.getByRole('button', { name: strings.undo.undo }));
      expect(undo).toHaveBeenCalledTimes(1);
    } finally {
      dimensions.mockRestore();
    }
  });

  test('says what was deleted, is announced, and its labelled Undo button puts it back', async () => {
    const putBack = jest.fn(() => Promise.resolve());
    await render(<Home />);
    await act(() => mockUndo.offer({ message: 'Deleted Gym', undo: putBack }));
    const message = within(screen.getByTestId('undo-bar')).getByText('Deleted Gym');
    expect(message.props.accessibilityLiveRegion).toBe('polite');
    await fireEvent.press(screen.getByRole('button', { name: strings.undo.undo }));
    expect(putBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('undo-bar')).toBeNull();
  });

  test('goes away by itself after 8 seconds', async () => {
    jest.useFakeTimers();
    try {
      await render(<Home />);
      await act(() => mockUndo.offer({ message: 'Deleted Gym', undo: () => Promise.resolve() }));
      expect(screen.getByTestId('undo-bar')).toBeTruthy();
      await act(() => jest.advanceTimersByTime(UNDO_MS));
      expect(screen.queryByTestId('undo-bar')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  test('an Undo that fails says so', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await render(<Home />);
    await act(() => mockUndo.offer({ message: 'Deleted Gym', undo: () => Promise.reject(new Error('disk')) }));
    await fireEvent.press(screen.getByRole('button', { name: strings.undo.undo }));
    expect(alert).toHaveBeenCalledWith(strings.errors.actions.undo.title, strings.errors.actions.undo.body);
    alert.mockRestore();
    warn.mockRestore();
  });
});


test('pinned notes show only titles beside pinned documents', async () => {
  mockNotes = [
    { id: 'note', title: 'Packing', body: 'PRIVATE NOTE BODY', tags: [], documentId: null, pinned: true, createdAt: 1, updatedAt: 1 },
    { id: 'blank-title', title: ' ', body: 'NEVER USE BODY AS TITLE', tags: [], documentId: null, pinned: true, createdAt: 1, updatedAt: 1 },
    { id: 'unpinned', title: 'Not pinned', body: 'Hidden', tags: [], documentId: null, pinned: false, createdAt: 1, updatedAt: 1 },
  ];
  await withCards([makeCard({ id: 'doc', name: 'Passport', pinned: true })], async () => {
    await render(<Home />);
    expect(within(await screen.findByTestId('pinned-note-note')).getByText('Packing')).toBeTruthy();
    expect(within(screen.getByTestId('pinned-note-blank-title')).getByText(strings.notes.untitled)).toBeTruthy();
    expect(screen.getByTestId('pinned-doc')).toBeTruthy();
    expect(screen.queryByTestId('pinned-note-unpinned')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toContain('PRIVATE NOTE BODY');
    expect(JSON.stringify(screen.toJSON())).not.toContain('NEVER USE BODY AS TITLE');
    await fireEvent.changeText(screen.getByTestId('search'), 'missing');
    await fireEvent.press(screen.getByTestId('pinned-note-note'));
    expect(mockPush).toHaveBeenCalledWith('/note-view/note');
    mockNotes = [];
    await screen.rerender(<Home />);
    expect(screen.queryByTestId('pinned-note-note')).toBeNull();
  });
});

test('home offers pinned notes even when there are no documents', async () => {
  mockNotes = [{ id: 'n', title: 'My note', body: 'Secret', tags: [], documentId: null, pinned: true, createdAt: 1, updatedAt: 1 }];
  await withCards([], async () => {
    await render(<Home />);
    expect(screen.getByTestId('pinned-note-n')).toBeTruthy();
    expect(screen.queryByTestId('empty-state')).toBeNull();
    await fireEvent.press(screen.getByTestId('pinned-note-n'));
    expect(mockPush).toHaveBeenCalledWith('/note-view/n');
  });
});

test('Select all adds filtered rows across sections and still allows deselection', async () => {
  await withCards([
    makeCard({ id: 'pin', pinned: true, tags: ['Trip'] }),
    makeCard({ id: 'other-pin', pinned: true, tags: ['Work'] }),
    makeCard({ id: 'other', tags: ['Work'] }),
    ...Array.from({ length: 25 }, (_, i) => makeCard({ id: `trip-${i}`, tags: ['Trip'] })),
  ], async () => {
    await renderHome();
    await fireEvent.press(screen.getByTestId('tag-chip-Trip'));
    await fireEvent(screen.getByTestId('row-trip-0'), 'longPress');
    await fireEvent.press(screen.getByLabelText(strings.selection.selectSection(strings.home.pinnedForQuickAccess)));
    expect(screen.getByText('2 selected')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(strings.selection.selectSection(strings.home.allDocuments)));
    expect(screen.getByText('26 selected')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('row-trip-0'));
    expect(screen.getByText('25 selected')).toBeTruthy();
  });
});
