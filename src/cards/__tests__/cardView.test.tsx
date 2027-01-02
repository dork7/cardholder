import '../../../test/setupGestures';
import { act, fireEvent, render as renderScreen, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, StyleSheet } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { makeCard } from '../../../test/fixtures';
import CardView from '../../../app/card/[id]';
import { createUndo, Removal } from '../../app/undo';
import { PdfUnavailableError } from '../../share/pdfUnavailable';
import { strings } from '../../strings';

jest.mock('../../ui/dialog', () => require('../../../test/dialogAsAlert').dialogAsAlert());
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockRefresh = jest.fn(() => Promise.resolve());
let mockCards: ReturnType<typeof makeCard>[] = [];
const mockLoadImage = jest.fn((id: string, side: string) => Promise.resolve(`${id}-${side}`));

let mockStatusHidden = false;
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ hidden }: { hidden: boolean }) => ((mockStatusHidden = hidden), null),
}));
let mockScreenOptions: Record<string, unknown> = {};
let mockShow: string | undefined;
jest.mock('expo-router', () => ({
  Stack: { Screen: ({ options }: { options: Record<string, unknown> }) => ((mockScreenOptions = options), null) },
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({ id: 'card1', show: mockShow }),
  useRouter: () => ({ back: () => mockBack(), push: (...a: unknown[]) => mockPush(...a) }),
}));
const mockSetBrightness = jest.fn(() => Promise.resolve());
let mockCardBrightness = true;
jest.mock('expo-brightness', () => ({
  getBrightnessAsync: () => Promise.resolve(0.5),
  setBrightnessAsync: () => mockSetBrightness(),
  restoreSystemBrightnessAsync: () => Promise.resolve(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockLockOrientation = jest.fn((_lock: number) => Promise.resolve());
jest.mock('expo-screen-orientation', () => ({
  OrientationLock: { DEFAULT: 0, PORTRAIT_UP: 3 },
  lockAsync: (lock: number) => mockLockOrientation(lock),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// Draws page n as "page-n"; the real renderer needs the native PDF module.
let mockCanWatermark = false;
let mockCanShareFiles = true;
jest.mock('../../images/pdf', () => ({
  get canWatermark() { return mockCanWatermark; },
  get canShareFiles() { return mockCanShareFiles; },
  renderPages: async (
    pdf: { pageCount: number },
    _edge: number,
    onPage: (i: number, img: { jpegBase64: string; aspect: number }) => void,
  ) => {
    for (let i = 0; i < pdf.pageCount; i++) onPage(i, { jpegBase64: `page-${i}`, aspect: 0.7 });
  },
}));
const mockShareCard = jest.fn((..._a: unknown[]) => Promise.resolve());
const mockShareMarked = jest.fn((..._a: unknown[]) => Promise.resolve());
const mockShareMarkdown = jest.fn((..._a: unknown[]) => Promise.resolve());
const mockExportPdf = jest.fn((..._a: unknown[]) => Promise.resolve());
const mockExportImages = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('../../share/shareCard', () => ({
  exportCardPdf: (...a: unknown[]) => mockExportPdf(...a),
  exportPdfImages: (...a: unknown[]) => mockExportImages(...a),
  shareCard: (...a: unknown[]) => mockShareCard(...a),
  shareCardWithWatermarks: (...a: unknown[]) => mockShareMarked(...a),
  shareCardMarkdown: (...a: unknown[]) => mockShareMarkdown(...a),
}));
jest.mock('../../analysis/readPhoto', () => ({ canReadText: true, readPhotoText: async (jpeg: string) => `TEXT ${jpeg}` }));
// Stable like the real provider's memoised value; a fresh object per render would reload images forever.
const mockRemove = jest.fn((_id: string) => Promise.resolve());
const mockRestore = jest.fn((_id: string) => Promise.resolve());
// The real undo module, so the screen's Undo bar shows what was offered.
const mockUndo = createUndo();
const mockOffer = jest.spyOn(mockUndo, 'offer') as jest.SpyInstance<void, [Removal]>;
const mockSetPinned = jest.fn((_id: string, _pinned: boolean) => Promise.resolve());
const mockSetSpace = jest.fn(async (_id: string, _space: string) => {});
const mockUpdate = jest.fn((_id: string, _fields: { tags: string[] }, _images?: unknown) => Promise.resolve());
const mockServices = {
  store: {
    loadImage: (id: string, side: string) => mockLoadImage(id, side),
    loadPdf: (id: string) => Promise.resolve(`${id}-pdf`),
    moveToRecentlyDeleted: (id: string) => mockRemove(id),
    restore: (id: string) => mockRestore(id),
    setPinned: (id: string, pinned: boolean) => mockSetPinned(id, pinned),
    setSpace: mockSetSpace,
    update: (id: string, fields: { tags: string[] }, images?: unknown) => images === undefined ? mockUpdate(id, fields) : mockUpdate(id, fields, images),
    get: (id: string) => Promise.resolve(mockCards.find((c) => c.id === id) ?? null),
  },
};
let mockWarnIdShare = true;
const mockSetWarnIdShare = jest.fn((_on: boolean) => Promise.resolve());
jest.mock('../../app/AppProvider', () => ({
  useApp: () => ({
    cardBrightness: mockCardBrightness,
    services: mockServices,
    cards: mockCards,
    notes: [],
    folders: [],
    refresh: () => mockRefresh(),
    undo: mockUndo,
    warnIdShare: mockWarnIdShare,
    setWarnIdShare: (on: boolean) => mockSetWarnIdShare(on),
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockUndo.end();
  mockWarnIdShare = true;
  mockCardBrightness = true;
  mockCanWatermark = false;
  mockCanShareFiles = true;
  mockShow = undefined;
});

const imageUri = (label: string) => screen.getByLabelText(label).props.source?.uri ?? screen.getByLabelText(label).props.source?.[0]?.uri;
const render = (element: React.ReactElement) => renderScreen(element, { wrapper: GestureHandlerRootView });

test('tapping the document image opens it full screen', async () => {
  mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: false })];
  await render(<CardView />);
  await act(() => fireGestureHandler(getByGestureTestId('image-single-tap'), [{ state: State.ACTIVE }]));
  await waitFor(() => expect(screen.getByTestId('staff-view')).toBeTruthy());
});

test('Details shows only the last four digits of a new payment number until revealed', async () => {
  const paymentCard = { number: '4111111111111111' };
  mockCards = [makeCard({ id: 'card1', paymentCard })];
  await render(<CardView />);
  await fireEvent.press(screen.getByTestId('view-details'));
  expect(screen.getByText('•••• 1111')).toBeTruthy();
  expect(screen.queryByText(paymentCard.number)).toBeNull();
  await fireEvent.press(screen.getByTestId('payment-card-reveal'));
  expect(screen.getByText(paymentCard.number)).toBeTruthy();
});

test('Details still masks and reveals a saved payment card number', async () => {
  const paymentCard = { number: '4111111111111111', network: 'Visa', cardholder: 'Sara', bank: 'HSBC', currency: 'AED' };
  mockCards = [makeCard({ id: 'card1', paymentCard })];
  await render(<CardView />);
  await fireEvent.press(screen.getByTestId('view-details'));
  expect(screen.getByText('4111 •••• •••• 1111')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('payment-card-reveal'));
  expect(screen.getByText(paymentCard.number)).toBeTruthy();
});

test('details shows the current Space and lets you move the document', async () => {
  mockCards = [makeCard({ id: 'card1', spaceId: 'family' })];
  const view = await render(<CardView />);
  await fireEvent.press(screen.getByTestId('view-details'));
  expect(screen.getByText('Family space')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('more-card'));
  await fireEvent.press(screen.getByTestId('move-to-space'));
  expect(screen.getByTestId('assign-space-family').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByTestId('assign-space-travel'));
  expect(mockSetSpace).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('save-space'));
  expect(mockSetSpace).toHaveBeenCalledWith('card1', 'travel');
  expect(mockRefresh).toHaveBeenCalled();
  mockCards = [makeCard({ id: 'card1', spaceId: 'travel' })];
  await view.rerender(<CardView />);
  expect(screen.getByText('Travel space')).toBeTruthy();
});

test('shows the front and the back of the card', async () => {
  mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: true, backAspect: 1.586 })];
  await render(<CardView />);
  await waitFor(() => expect(imageUri(strings.card.imageLabel('Gym', strings.card.front))).toBe('data:image/jpeg;base64,card1-front'));
  expect(imageUri(strings.card.imageLabel('Gym', strings.card.back))).toBe('data:image/jpeg;base64,card1-back');
});

test('the photo fills its frame instead of collapsing to zero width', async () => {
  mockCards = [makeCard({ id: 'card1', name: 'Gym' })];
  await render(<CardView />);
  await waitFor(() => screen.getByLabelText(strings.card.imageLabel('Gym', strings.card.front)));
  const style = StyleSheet.flatten(screen.getByLabelText(strings.card.imageLabel('Gym', strings.card.front)).props.style);
  expect(style).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 });
});

test('a card without a back shows only the front', async () => {
  mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: false })];
  await render(<CardView />);
  await waitFor(() => screen.getByLabelText(strings.card.imageLabel('Gym', strings.card.front)));
  expect(screen.queryByLabelText(strings.card.imageLabel('Gym', strings.card.back))).toBeNull();
  expect(mockLoadImage).not.toHaveBeenCalledWith('card1', 'back');
});

test('a profile shows its drawn card full width with no expiry, and Edit opens the profile form', async () => {
  mockCards = [makeCard({ id: 'card1', name: 'Sara', personId: 'sara', profile: { dateOfBirth: '1990-05-04', bloodGroup: 'AB-', template: 'medical' } })];
  await render(<CardView />);
  const picture = within(screen.getByTestId('profile-picture')).getByLabelText(/^Profile of Sara\. .*Blood group AB−$/);
  await waitFor(() => expect(picture.props.source?.uri ?? picture.props.source?.[0]?.uri).toBe('data:image/jpeg;base64,card1-front'));
  expect(screen.queryByText(strings.card.front)).toBeNull();
  expect(screen.queryByTestId('card-expiry')).toBeNull();
  await fireEvent.press(screen.getByTestId('more-card'));
  expect(screen.queryByTestId('change-profile-template')).toBeNull();
  await fireEvent.press(screen.getByTestId('show-profile-qr'));
  expect(mockPush).toHaveBeenCalledWith('/profile/qr?id=card1');
  await fireEvent.press(screen.getByTestId('more-card'));
  await fireEvent.press(screen.getByTestId('edit-card'));
  expect(mockPush).toHaveBeenCalledWith('/profile/card1');
});

describe('actions', () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    mockCards = [makeCard({ id: 'card1', name: 'Gym' })];
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => alert.mockRestore());

  // Alert.alert(title, body, buttons): press the button with this label.
  const pressInAlert = async (label: string) => {
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => unknown }[];
    await buttons.find((b) => b.text === label)?.onPress?.();
  };
  // PDF, Edit and Delete live in the More sheet; picking one closes it.
  const pressInMore = async (name: string) => {
    await fireEvent.press(screen.getByRole('button', { name: strings.card.more }));
    await fireEvent.press(screen.getByRole('menuitem', { name }));
    expect(screen.queryByTestId('card-more-sheet')).toBeNull();
  };

  test('the action row holds only Share, Pin and More', async () => {
    await render(<CardView />);
    const row = within(screen.getByTestId('card-actions'));
    expect(row.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      strings.card.share,
      strings.card.pin,
      strings.card.more,
    ]);
    expect(screen.queryByRole('button', { name: strings.card.edit })).toBeNull();
    expect(screen.queryByRole('button', { name: strings.edit.deleteCard })).toBeNull();
    expect(screen.queryByRole('button', { name: strings.card.exportPdf })).toBeNull();
  });

  test('More is announced as a button that opens a menu', async () => {
    await render(<CardView />);
    const more = screen.getByRole('button', { name: strings.card.more });
    expect(more.props.accessibilityHint).toBe(strings.card.moreHint);
    expect(more.props.accessibilityState).toMatchObject({ expanded: false });
  });

  test('More opens a sheet listing PDF, Edit and Delete, each labelled', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.more }));
    const sheet = within(screen.getByTestId('card-more-sheet'));
    expect(sheet.getAllByRole('menuitem').map((b) => b.props.accessibilityLabel)).toEqual([
      strings.card.exportPdf,
      strings.card.moveToSpace,
      strings.card.edit,
      strings.edit.deleteCard,
    ]);
    expect(screen.getByRole('button', { name: strings.card.more }).props.accessibilityState).toMatchObject({ expanded: true });
    await fireEvent.press(sheet.getByRole('button', { name: strings.common.cancel }));
    expect(screen.queryByTestId('card-more-sheet')).toBeNull();
  });

  test('the footer stacks full-width primary Show above secondary Close', async () => {
    await render(<CardView />);
    const footer = within(screen.getByTestId('card-footer'));
    expect(footer.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      strings.card.share, strings.card.pin, strings.card.more, strings.card.showToStaff, strings.common.close,
    ]);
    expect(within(screen.getByTestId('card-header')).queryByTestId('close-card')).toBeNull();
    const show = screen.getByTestId('show-to-staff');
    const close = screen.getByTestId('close-card');
    expect(show.parent).toBe(close.parent);
    expect(StyleSheet.flatten(show.parent?.props.style).flexDirection).not.toBe('row');
    expect(StyleSheet.flatten(show.props.style).minHeight).toBeGreaterThanOrEqual(48);
    expect(StyleSheet.flatten(show.props.style).backgroundColor).not.toBe(StyleSheet.flatten(close.props.style).backgroundColor);
    await fireEvent.press(close);
    expect(mockBack).toHaveBeenCalled();
  });

  test('Edit opens this card in the edit screen', async () => {
    await render(<CardView />);
    await pressInMore(strings.card.edit);
    expect(mockPush).toHaveBeenCalledWith('/edit/card1');
  });

  test('Delete removes the card at once, with no dialog, goes back and offers Undo', async () => {
    await render(<CardView />);
    await pressInMore(strings.edit.deleteCard);
    expect(alert).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    expect(mockRemove).toHaveBeenCalledWith('card1');
    expect(mockRefresh).toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
    expect(mockOffer).toHaveBeenCalledWith(expect.objectContaining({ message: 'Deleted Gym' }));
  });

  test('Undo brings the deleted card back from Recently deleted', async () => {
    await render(<CardView />);
    await pressInMore(strings.edit.deleteCard);
    mockRefresh.mockClear();
    await mockOffer.mock.calls[0][0].undo();
    expect(mockRestore).toHaveBeenCalledWith('card1');
    expect(mockRefresh).toHaveBeenCalled();
  });

  test('a delete that fails says so, stays on the card and offers no Undo', async () => {
    mockRemove.mockRejectedValueOnce(new Error('disk'));
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await render(<CardView />);
    await pressInMore(strings.edit.deleteCard);
    expect(alert).toHaveBeenCalledWith(strings.errors.actions.delete.title, strings.errors.actions.delete.body);
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockOffer).not.toHaveBeenCalled();
  });

  test('Quick share hands the whole card to the share sheet; an ID asks first', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.share }));
    expect(mockShareCard).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
    expect(alert).not.toHaveBeenCalled();

    mockShareCard.mockClear();
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.share }));
    expect(alert).toHaveBeenCalledWith(strings.card.shareIdTitle, strings.card.shareIdBody, expect.any(Array));
    expect(mockShareCard).not.toHaveBeenCalled();
    await pressInAlert(strings.idShare.share);
    expect(mockShareCard).toHaveBeenCalled();
  });

  test('a supported build offers reusable watermarks before sharing', async () => {
    mockCanWatermark = true;
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('share-card'));
    expect(screen.getByTestId('share-watermark-sheet')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Watermark text'), 'For Alice');
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'For Alice' }).props.accessibilityState.selected).toBe(true));
    await fireEvent.press(screen.getByRole('button', { name: 'Share with watermark' }));
    expect(mockShareMarked).toHaveBeenCalledWith(mockServices.store, mockCards[0], ['For Alice']);
  });

  test('sharing a profile asks before sending its card as an image or PDF', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Sara', profile: { dateOfBirth: null, bloodGroup: 'unknown', template: 'medical' } })];
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('share-card'));
    expect(alert).toHaveBeenCalledWith(strings.profiles.shareTitle, strings.profiles.shareBody, expect.any(Array));
    expect(mockShareCard).not.toHaveBeenCalled();
    await pressInAlert(strings.idShare.share);
    expect(mockShareCard).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
    alert.mockClear();
    await pressInMore(strings.card.exportPdf);
    expect(alert).toHaveBeenCalledWith(strings.profiles.shareTitle, strings.profiles.shareBody, expect.any(Array));
    expect(mockExportPdf).not.toHaveBeenCalled();
    await pressInAlert(strings.idShare.share);
    expect(mockExportPdf).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
  });

  test('a profile places Delete apart from Edit in the details actions', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Sara', profile: { dateOfBirth: null, bloodGroup: 'unknown', template: 'medical' } })];
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('more-card'));
    const edit = screen.getByTestId('edit-card');
    const remove = screen.getByTestId('delete-card');
    expect(StyleSheet.flatten(remove.props.style).marginTop).toBeGreaterThan(StyleSheet.flatten(edit.props.style).marginTop ?? 0);
  });

  test('a failed share says the share failed and what to try', async () => {
    mockShareCard.mockRejectedValueOnce(new Error('share sheet closed badly'));
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.share }));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(strings.errors.actions.share.title, strings.errors.actions.share.body),
    );
  });

  test('a PDF export on a build without PDFs asks for an update', async () => {
    mockExportPdf.mockRejectedValueOnce(new PdfUnavailableError('no pdf'));
    await render(<CardView />);
    await pressInMore(strings.card.exportPdf);
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        strings.errors.actions.exportPdf.title,
        strings.errors.actions.exportPdf.pdfUnavailable,
      ),
    );
  });

  test('the ID warning offers Cancel, Share and Don\'t ask again', async () => {
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.share }));
    expect(alert).toHaveBeenCalledTimes(1);
    const buttons = alert.mock.calls[0][2] as { text: string }[];
    expect(buttons.map((b) => b.text)).toEqual([strings.common.cancel, strings.idShare.share, strings.idShare.dontAskAgain]);
    await pressInAlert(strings.common.cancel);
    expect(mockShareCard).not.toHaveBeenCalled();
    expect(mockSetWarnIdShare).not.toHaveBeenCalled();
  });

  test("Don't ask again shares and turns the warning off", async () => {
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.share }));
    await pressInAlert(strings.idShare.dontAskAgain);
    expect(mockSetWarnIdShare).toHaveBeenCalledWith(false);
    expect(mockShareCard).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
  });

  test('with the warning off, an ID shares without asking', async () => {
    mockWarnIdShare = false;
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.share }));
    expect(alert).not.toHaveBeenCalled();
    expect(mockShareCard).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
  });

  test('a PDF offers Export as image, which sends every page through the share sheet', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Policy', pdf: { pageCount: 3, coverPage: 0 } })];
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.more }));
    const sheet = within(screen.getByTestId('card-more-sheet'));
    expect(sheet.getAllByRole('menuitem').map((b) => b.props.accessibilityLabel)).toEqual([
      strings.card.exportPdf,
      strings.card.exportImages,
      strings.card.moveToSpace,
      strings.card.edit,
      strings.edit.deleteCard,
    ]);
    await fireEvent.press(sheet.getByRole('menuitem', { name: strings.card.exportImages }));
    await waitFor(() => expect(mockExportImages).toHaveBeenCalledWith(mockServices.store, mockCards[0]));
  });

  test('Export as image is hidden on a build that cannot share several files', async () => {
    mockCanShareFiles = false;
    mockCards = [makeCard({ id: 'card1', name: 'Policy', pdf: { pageCount: 3, coverPage: 0 } })];
    await render(<CardView />);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.more }));
    expect(screen.queryByTestId('export-images')).toBeNull();
  });

  test('a failed Export as image says what to try', async () => {
    mockExportImages.mockRejectedValueOnce(new Error('render failed'));
    mockCards = [makeCard({ id: 'card1', name: 'Policy', pdf: { pageCount: 1, coverPage: 0 } })];
    await render(<CardView />);
    await pressInMore(strings.card.exportImages);
    await waitFor(() => expect(alert).toHaveBeenCalledWith(
      strings.errors.actions.exportImages.title, strings.errors.actions.exportImages.body));
  });

  test('PDF export goes straight to the share sheet, with no Send-or-Save dialog', async () => {
    await render(<CardView />);
    await pressInMore(strings.card.exportPdf);
    expect(alert).not.toHaveBeenCalled();
    expect(mockExportPdf).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
  });

  test('PDF export of an ID asks once, then goes straight to the share sheet', async () => {
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await pressInMore(strings.card.exportPdf);
    expect(alert).toHaveBeenCalledWith(strings.card.shareIdTitle, strings.card.shareIdBody, expect.any(Array));
    expect(mockExportPdf).not.toHaveBeenCalled();
    await pressInAlert(strings.idShare.share);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(mockExportPdf).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
  });

  test('with the warning off, PDF export of an ID asks nothing', async () => {
    mockWarnIdShare = false;
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await pressInMore(strings.card.exportPdf);
    expect(alert).not.toHaveBeenCalled();
    expect(mockExportPdf).toHaveBeenCalledWith(mockServices.store, mockCards[0]);
  });

  test('there is no QR send any more', async () => {
    await render(<CardView />);
    expect(screen.queryByTestId('send-card')).toBeNull();
  });

});

test('Pin puts the card on the home page; a pinned card offers Unpin', async () => {
  mockCards = [makeCard({ id: 'card1', pinned: false })];
  await render(<CardView />);
  await fireEvent.press(screen.getByRole('button', { name: strings.card.pin }));
  expect(mockSetPinned).toHaveBeenCalledWith('card1', true);
  expect(mockRefresh).toHaveBeenCalled();

  mockCards = [makeCard({ id: 'card1', pinned: true })];
  await render(<CardView />);
  await fireEvent.press(screen.getByRole('button', { name: strings.card.unpin }));
  expect(mockSetPinned).toHaveBeenCalledWith('card1', false);
});

test('shows how close the expiry is', async () => {
  jest.useFakeTimers({ now: new Date(2026, 9, 25, 12, 0), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  try {
    mockCards = [makeCard({ id: 'card1', expiresOn: '2026-10-30' })];
    await render(<CardView />);
    expect(screen.getByTestId('card-expiry').props.children).toBe(strings.card.expiresIn(5));
  } finally {
    jest.useRealTimers();
  }
});

test('the card view may turn sideways; leaving it locks portrait again', async () => {
  mockCards = [makeCard({ id: 'card1' })];
  await render(<CardView />);
  expect(mockLockOrientation).toHaveBeenLastCalledWith(0);
  await screen.unmount();
  expect(mockLockOrientation).toHaveBeenLastCalledWith(3);
});

test('in landscape the front and back sit side by side, with only Close below', async () => {
  const dims = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 844, height: 390, scale: 3, fontScale: 1 });
  try {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: true, backAspect: 1.586 })];
    await render(<CardView />);
    expect(StyleSheet.flatten(screen.getByTestId('card-sides').props.style).flexDirection).toBe('row');
    expect(screen.getByLabelText(strings.card.imageLabel('Gym', strings.card.back))).toBeTruthy();
    expect(screen.queryByTestId('edit-card')).toBeNull();
    expect(screen.getByTestId('close-card')).toBeTruthy();
  } finally {
    dims.mockRestore();
  }
});

test('full screen in landscape puts the owner label and buttons beside the card, not over it (#95)', async () => {
  const dims = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 844, height: 390, scale: 3, fontScale: 1 });
  try {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: true, backAspect: 1.586 })];
    mockShow = '1';
    await render(<CardView />);
    expect(StyleSheet.flatten(screen.getByTestId('staff-view').props.style).flexDirection).toBe('row');
    expect(StyleSheet.flatten(screen.getByTestId('staff-controls').props.style).position).toBeUndefined();
    expect(screen.getByTestId('finish-staff')).toBeTruthy();
  } finally {
    dims.mockRestore();
  }
});

describe('show to staff', () => {
  beforeEach(() => {
    mockCards = [makeCard({ id: 'card1' })];
  });

  test('on Android it fills this screen instead of a separate Modal window, so the status bar hides (#44)', async () => {
    const { Platform } = jest.requireActual<typeof import('react-native')>('react-native');
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      await render(<CardView />);
      await fireEvent.press(screen.getByTestId('show-to-staff'));
      expect(screen.getByTestId('staff-modal').props.presentationStyle).toBeUndefined();
      expect(mockStatusHidden).toBe(true);
      await fireEvent(screen.getByTestId('finish-staff'), 'longPress');
      expect(mockStatusHidden).toBe(false);
    } finally {
      Platform.OS = os;
    }
  });

  test('fills the display with one fitted photo, hides chrome and status bar, and swallows modal dismissal', async () => {
    mockCardBrightness = false;
    await render(<CardView />);
    expect(mockSetBrightness).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    const modal = screen.getByTestId('staff-modal');
    expect(modal.props.presentationStyle).toBe('fullScreen');
    expect(modal.props.supportedOrientations).toEqual(['portrait', 'landscape-left', 'landscape-right']);
    expect(mockStatusHidden).toBe(true);
    for (const id of ['card-header', 'card-footer', 'card-tags', 'view-details', 'card-expiry']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    const image = screen.getByLabelText(strings.card.imageLabel('Gym', strings.card.front));
    expect(image.props.contentFit).toBe('contain');
    expect(StyleSheet.flatten(screen.getByTestId('staff-view').props.style)).toMatchObject({ flex: 1, padding: 0 });
    await fireEvent(modal, 'requestClose');
    expect(screen.getByTestId('finish-staff')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    await waitFor(() => expect(mockSetBrightness).toHaveBeenCalled());
    await fireEvent(screen.getByTestId('finish-staff'), 'longPress');
    expect(mockStatusHidden).toBe(false);
    expect(screen.getByTestId('card-header')).toBeTruthy();
  });

  test('portrait controls reserve visible photo space, including the Fit action', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: true })];
    mockShow = '1';
    await render(<CardView />);
    const controls = screen.getByTestId('staff-controls');
    const slot = screen.getByTestId('staff-picture-slot');
    expect(StyleSheet.flatten(controls.props.style).position).toBeUndefined();
    expect(StyleSheet.flatten(slot.props.style).flex).toBe(1);
    expect(screen.getByTestId('staff-view').children.indexOf(slot)).toBeLessThan(screen.getByTestId('staff-view').children.indexOf(controls));

    const photo = await screen.findByLabelText(strings.card.imageLabel('Gym', strings.card.front));
    await fireEvent(photo, 'accessibilityAction', { nativeEvent: { actionName: 'zoomIn' } });
    await screen.findByRole('button', { name: strings.card.fitToScreen });
    const resizedControls = screen.getByTestId('staff-controls');
    expect(within(resizedControls).getByRole('button', { name: strings.card.fitToScreen })).toBeTruthy();
    expect(StyleSheet.flatten(resizedControls.props.style).position).toBeUndefined();
  });

  test('Flip shows the other side full screen and keeps it when staff mode is reopened', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: true })];
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    await fireEvent.press(screen.getByRole('button', { name: strings.card.flip }));
    expect(screen.queryByLabelText(strings.card.imageLabel('Gym', strings.card.front))).toBeNull();
    const image = screen.getByLabelText(strings.card.imageLabel('Gym', strings.card.back));
    expect(image.props.contentFit).toBe('contain');
    expect(image.props.accessibilityHint).toBe(strings.card.zoomHint);
    await fireEvent(image, 'accessibilityAction', { nativeEvent: { actionName: 'zoomIn' } });
    await fireEvent(screen.getByTestId('finish-staff'), 'longPress');
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    expect(screen.getByLabelText(strings.card.imageLabel('Gym', strings.card.back))).toBeTruthy();
  });

  test('dragging a zoomed photo leaves Show mode and the selected side in place', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: true })];
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    const front = strings.card.imageLabel('Gym', strings.card.front);
    const back = strings.card.imageLabel('Gym', strings.card.back);
    const photo = await screen.findByLabelText(front);
    await fireEvent(photo, 'load', { nativeEvent: { source: { width: 300, height: 600 } } });
    await fireEvent(screen.getByTestId('zoomable-image-viewport'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 600 } },
    });

    await act(() => fireGestureHandler(getByGestureTestId('image-double-tap'), [{ state: State.ACTIVE }]));
    const fit = await screen.findByRole('button', { name: strings.card.fitToScreen });
    expect(within(screen.getByTestId('staff-controls')).getByRole('button', { name: strings.card.fitToScreen })).toBe(fit);
    await act(() => fireGestureHandler(getByGestureTestId('image-pan'), [
      { state: State.ACTIVE, x: 150, y: 300, numberOfPointers: 1 },
      { state: State.ACTIVE, x: 220, y: 380, numberOfPointers: 1 },
    ]));
    expect(screen.getByLabelText(front)).toBeTruthy();
    expect(screen.queryByLabelText(back)).toBeNull();
    expect(screen.getByTestId('finish-staff')).toBeTruthy();
    expect(mockScreenOptions.gestureEnabled).toBe(false);
    expect(mockBack).not.toHaveBeenCalled();

    await fireEvent.press(fit);
    await waitFor(() => expect(screen.queryByRole('button', { name: strings.card.fitToScreen })).toBeNull());
    await fireEvent.press(screen.getByRole('button', { name: strings.card.flip }));
    expect(await screen.findByLabelText(back)).toBeTruthy();
  });

  test('a Show shortcut starts in Show mode and holding finish returns to the document', async () => {
    mockShow = '1';
    await render(<CardView />);
    expect(screen.getByTestId('finish-staff')).toBeTruthy();
    expect(screen.queryByTestId('close-card')).toBeNull();
    expect(screen.queryByTestId('card-actions')).toBeNull();
    expect(mockScreenOptions.gestureEnabled).toBe(false);
    await fireEvent(screen.getByTestId('finish-staff'), 'longPress');
    expect(screen.getByTestId('close-card')).toBeTruthy();
    expect(mockScreenOptions.gestureEnabled).toBe(true);
  });

  test('Show back closes the full-screen view safely', async () => {
    const back = jest.spyOn(require('react-native').BackHandler, 'addEventListener');
    await render(<CardView />);
    expect(mockScreenOptions.gestureEnabled).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: strings.card.showToStaff }));
    for (const id of ['delete-card', 'share-card', 'pin-card', 'edit-card', 'close-card']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(mockScreenOptions.gestureEnabled).toBe(false);
    const handler = back.mock.calls.at(-1)?.[1] as () => boolean;
    await act(async () => expect(handler()).toBe(true));
    expect(screen.queryByTestId('staff-view')).toBeNull();
    expect(screen.getByTestId('close-card')).toBeTruthy();
    back.mockRestore();
  });

  test('Show rotates in quarter turns and exposes full-width brightness and hold controls, with no tap-to-close', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    await fireEvent(screen.getByTestId('staff-picture-slot'), 'layout', { nativeEvent: { layout: { width: 300, height: 600 } } });
    await fireEvent.press(screen.getByTestId('rotate-staff'));
    expect(StyleSheet.flatten(screen.getByTestId('staff-picture').props.style)).toMatchObject({ width: 600, height: 300, transform: [{ rotate: '90deg' }] });
    await fireEvent.press(screen.getByTestId('brightness-staff'));
    expect(screen.getByRole('button', { name: strings.card.fullBrightnessOn })).toBeTruthy();
    expect(screen.getByTestId('brightness-staff').props.accessibilityState).toMatchObject({ selected: false });
    expect(StyleSheet.flatten(screen.getByTestId('staff-action-buttons').props.style).width).toBe('100%');
    expect(StyleSheet.flatten(screen.getByTestId('staff-toggles').props.style).alignSelf).toBe('flex-end');
    expect(screen.queryByTestId('close-staff')).toBeNull();
  });

  test('a tap on finish only explains; holding it unlocks', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    await fireEvent.press(screen.getByTestId('finish-staff'));
    expect(screen.getByText(strings.card.staffHoldReminder)).toBeTruthy();
    expect(screen.queryByTestId('close-card')).toBeNull();
    await fireEvent(screen.getByTestId('finish-staff'), 'longPress');
    expect(screen.getByTestId('close-card')).toBeTruthy();
    expect(mockScreenOptions.gestureEnabled).toBe(true);
  });
});

describe('a PDF card', () => {
  const pdfCard = () => makeCard({ id: 'card1', name: 'Policy', pdf: { pageCount: 3, coverPage: 1 } });

  test('shows every page of the PDF instead of a front and back', async () => {
    mockCards = [pdfCard()];
    await render(<CardView />);
    const page = (n: number) => strings.card.imageLabel('Policy', strings.card.page(n, 3));
    await fireEvent(screen.getByTestId('pdf-pager'), 'layout', { nativeEvent: { layout: { width: 300, height: 500 } } });
    await waitFor(() => expect(imageUri(page(1))).toBe('data:image/jpeg;base64,page-0'));
    expect(imageUri(page(3))).toBe('data:image/jpeg;base64,page-2');
    expect(screen.getByText(strings.card.page(1, 3))).toBeTruthy();
    expect(screen.queryByLabelText(strings.card.imageLabel('Policy', strings.card.front))).toBeNull();
  });

  test('a zoomed PDF page keeps horizontal drags for panning until Fit to screen', async () => {
    mockCards = [pdfCard()];
    await render(<CardView />);
    await fireEvent(screen.getByTestId('pdf-pager'), 'layout', { nativeEvent: { layout: { width: 300, height: 500 } } });
    const page = await screen.findByLabelText(strings.card.imageLabel('Policy', strings.card.page(1, 3)));
    await fireEvent(page, 'accessibilityAction', { nativeEvent: { actionName: 'zoomIn' } });
    const fit = await screen.findByRole('button', { name: strings.card.fitToScreen });
    expect(screen.getByTestId('pdf-pages').props.scrollEnabled).toBe(false);
    expect(mockScreenOptions.gestureEnabled).toBe(false);
    await fireEvent.press(fit);
    await waitFor(() => expect(screen.getByTestId('pdf-pages').props.scrollEnabled).toBe(true));
    expect(mockScreenOptions.gestureEnabled).toBe(true);
  });

  test('a near-fit PDF pinch gives horizontal paging back when the gesture ends', async () => {
    mockCards = [pdfCard()];
    await render(<CardView />);
    await fireEvent(screen.getByTestId('pdf-pager'), 'layout', { nativeEvent: { layout: { width: 300, height: 500 } } });
    await screen.findByLabelText(strings.card.imageLabel('Policy', strings.card.page(1, 3)));
    await act(() => fireGestureHandler(getByGestureTestId('image-pinch'), [
      { state: State.ACTIVE, scale: 1, numberOfPointers: 2 },
      { state: State.ACTIVE, scale: 1.01, numberOfPointers: 2 },
      { state: State.END, scale: 1.01, numberOfPointers: 2 },
    ]));
    await waitFor(() => expect(screen.getByTestId('pdf-pages').props.scrollEnabled).toBe(true));
  });

  test('staff mode keeps the current PDF page, hides the counter, and preserves it on exit', async () => {
    mockCards = [pdfCard()];
    await render(<CardView />);
    const layout = { nativeEvent: { layout: { width: 300, height: 500 } } };
    await fireEvent(screen.getByTestId('pdf-pager'), 'layout', layout);
    await fireEvent(screen.getByTestId('pdf-pages'), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 300 } } });
    expect(screen.getByText(strings.card.page(2, 3))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    expect(screen.queryByText(strings.card.page(2, 3))).toBeNull();
    await fireEvent(screen.getByTestId('pdf-pager'), 'layout', layout);
    await fireEvent(screen.getByTestId('finish-staff'), 'longPress');
    expect(screen.getByText(strings.card.page(2, 3))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    await fireEvent(screen.getByTestId('pdf-pager'), 'layout', layout);
    await fireEvent(screen.getByTestId('pdf-pages'), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 600 } } });
    await fireEvent(screen.getByTestId('finish-staff'), 'longPress');
    expect(screen.getByText(strings.card.page(3, 3))).toBeTruthy();
  });

});

describe('details (.md)', () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    mockCards = [makeCard({ id: 'card1', name: 'Residence', hasBack: true, readText: { front: 'RESIDENCE PERMIT', back: 'Sponsor: ACME' } })];
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => alert.mockRestore());

  test('the card opens on its photos; Details shows the scanned text as a Markdown file', async () => {
    await render(<CardView />);
    expect(screen.getByTestId('card-sides')).toBeTruthy();
    expect(screen.queryByTestId('card-markdown')).toBeNull();
    await fireEvent.press(screen.getByTestId('view-details'));
    const md = screen.getByTestId('card-markdown').props.children as string;
    expect(md).toContain('# Residence');
    expect(md).toContain('RESIDENCE PERMIT');
    expect(md).toContain('Sponsor: ACME');
    expect(md).toContain('`card1`');
    expect(screen.queryByTestId('card-sides')).toBeNull();
    await fireEvent.press(screen.getByTestId('view-card'));
    expect(screen.getByTestId('card-sides')).toBeTruthy();
  });

  test('Save .md file shares the same Markdown; an ID asks first', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('view-details'));
    const md = screen.getByTestId('card-markdown').props.children;
    await fireEvent.press(screen.getByTestId('save-markdown'));
    expect(mockShareMarkdown).toHaveBeenCalledWith(mockCards[0], md);
    expect(alert).not.toHaveBeenCalled();

    mockShareMarkdown.mockClear();
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('view-details'));
    await fireEvent.press(screen.getByTestId('save-markdown'));
    expect(alert).toHaveBeenCalledWith(strings.card.shareIdTitle, strings.card.shareIdBody, expect.any(Array));
    expect(mockShareMarkdown).not.toHaveBeenCalled();
  });

  test('with the warning off, the .md file of an ID shares without asking', async () => {
    mockWarnIdShare = false;
    mockCards = [makeCard({ id: 'card1', tags: ['ID'] })];
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('view-details'));
    await fireEvent.press(screen.getByTestId('save-markdown'));
    expect(alert).not.toHaveBeenCalled();
    expect(mockShareMarkdown).toHaveBeenCalled();
  });

  test('with Details open, Quick share sends only the .md file, not the pictures', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('view-details'));
    const md = screen.getByTestId('card-markdown').props.children;
    expect(screen.getByTestId('share-card').props.accessibilityHint).toBe(strings.card.shareMarkdownHint);
    await fireEvent.press(screen.getByTestId('share-card'));
    expect(mockShareMarkdown).toHaveBeenCalledWith(mockCards[0], md);
    expect(mockShareCard).not.toHaveBeenCalled();

    // Back on the photos, it shares the card again.
    mockShareMarkdown.mockClear();
    await fireEvent.press(screen.getByTestId('view-card'));
    await fireEvent.press(screen.getByTestId('share-card'));
    expect(mockShareCard).toHaveBeenCalled();
    expect(mockShareMarkdown).not.toHaveBeenCalled();
  });

  test('showing the card to staff switches back to the photos and hides Details', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('view-details'));
    await fireEvent.press(screen.getByTestId('show-to-staff'));
    expect(screen.getByTestId('staff-view')).toBeTruthy();
    expect(screen.queryByTestId('view-details')).toBeNull();
  });
});

describe('tags', () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', tags: ['work', 'family'] }), makeCard({ id: 'card2', name: 'Bank', tags: ['finance'] })];
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => alert.mockRestore());

  const removeButton = (tag: string) => screen.getByRole('button', { name: strings.tags.removeLabel(tag) });

  test("the card's tags show under its name, each with a labelled remove button of at least 44 pt", async () => {
    await render(<CardView />);
    expect(screen.getByText('family')).toBeTruthy();
    const style = StyleSheet.flatten(removeButton('work').props.style);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });

  test('one tap removes a tag at once, with no hold and no dialog, and the Undo bar says so', async () => {
    await render(<CardView />);
    await fireEvent.press(removeButton('work'));
    expect(alert).not.toHaveBeenCalled();
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('card1', expect.objectContaining({ tags: ['family'] })));
    expect(mockRefresh).toHaveBeenCalled();
    expect(within(screen.getByTestId('undo-bar')).getByText('Removed tag work')).toBeTruthy();
  });

  test("Undo puts the tag back where it was and leaves the card's other tags as they are", async () => {
    await render(<CardView />);
    await fireEvent.press(removeButton('work'));
    await waitFor(() => expect(mockOffer).toHaveBeenCalled());
    // Meanwhile the card gained a tag; Undo must not lose it.
    mockCards = [makeCard({ id: 'card1', name: 'Gym', tags: ['family', 'car'] })];
    mockUpdate.mockClear();
    mockRefresh.mockClear();
    await fireEvent.press(screen.getByTestId('undo-button'));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('card1', expect.objectContaining({ tags: ['work', 'family', 'car'] })));
    expect(mockRefresh).toHaveBeenCalled();
    expect(screen.queryByTestId('undo-bar')).toBeNull();
  });

  test("an Undo that can't put the tag back says so in terms of the tag", async () => {
    await render(<CardView />);
    await fireEvent.press(removeButton('work'));
    await waitFor(() => expect(mockOffer).toHaveBeenCalled());
    mockCards = [makeCard({ id: 'card1', name: 'Gym', tags: ['family'] })];
    mockUpdate.mockRejectedValueOnce(new Error('disk'));
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await fireEvent.press(screen.getByTestId('undo-button'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(strings.errors.actions.undoTag.title, strings.errors.actions.undoTag.body));
  });

  test('Undo keeps to the 8-tag limit: a document that filled up meanwhile is left as it is, and the user is told', async () => {
    await render(<CardView />);
    await fireEvent.press(removeButton('work'));
    await waitFor(() => expect(mockOffer).toHaveBeenCalled());
    mockCards = [makeCard({ id: 'card1', name: 'Gym', tags: ['family', '2', '3', '4', '5', '6', '7', '8'] })];
    mockUpdate.mockClear();
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await fireEvent.press(screen.getByTestId('undo-button'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(strings.errors.actions.undoTag.title, strings.errors.actions.undoTag.tooManyTags),
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  test('a removal that fails says so and offers no Undo', async () => {
    mockUpdate.mockRejectedValueOnce(new Error('disk'));
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    await render(<CardView />);
    await fireEvent.press(removeButton('work'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(strings.errors.actions.tags.title, strings.errors.actions.tags.body));
    expect(mockOffer).not.toHaveBeenCalled();
    expect(screen.queryByTestId('undo-bar')).toBeNull();
  });

  test('+ Tag opens with assigned tags selected and saves a revised selection', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('add-tag'));
    expect(screen.getByTestId('tag-option-work').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('tag-option-family'));
    expect(screen.getByTestId('tag-option-family').props.accessibilityState.selected).toBe(false);
    await fireEvent.press(screen.getByTestId('tag-option-finance'));
    await fireEvent.changeText(screen.getByTestId('tag-input'), '  Gym  pass ');
    await fireEvent(screen.getByTestId('tag-input'), 'submitEditing');
    expect(screen.getByText(strings.tags.save)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tag-sheet-apply'));
    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith('card1', expect.objectContaining({ tags: ['work', 'finance', 'Gym pass'] })),
    );
  });

  test('all assigned tags can be removed in the tag picker', async () => {
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('add-tag'));
    await fireEvent.press(screen.getByTestId('tag-option-work'));
    await fireEvent.press(screen.getByTestId('tag-option-family'));
    await fireEvent.press(screen.getByTestId('tag-sheet-apply'));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('card1', expect.objectContaining({ tags: [] })));
  });

  test('a card without tags still offers + Tag', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', tags: [] })];
    await render(<CardView />);
    expect(screen.getByTestId('add-tag')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Tag / })).toBeNull();
  });

  test('refuses to go over 8 tags on a card, and changes nothing', async () => {
    mockCards = [makeCard({ id: 'card1', name: 'Gym', tags: ['1', '2', '3', '4', '5', '6', '7'] })];
    await render(<CardView />);
    await fireEvent.press(screen.getByTestId('add-tag'));
    for (const t of ['a', 'b']) {
      await fireEvent.changeText(screen.getByTestId('tag-input'), t);
      await fireEvent.press(screen.getByTestId('tag-input-add'));
    }
    await fireEvent.press(screen.getByTestId('tag-sheet-apply'));
    expect(alert).toHaveBeenCalledWith(strings.tags.tooManyTitle, strings.tags.tooMany(1, 8));
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

test('Recreate .md reads the document again and refreshes its Details', async () => {
  mockCards = [makeCard({ id: 'card1', name: 'Gym', hasBack: true, readText: { front: 'OLD', back: '' } })];
  await render(<CardView />);
  await fireEvent.press(screen.getByTestId('view-details'));
  await fireEvent.press(screen.getByTestId('recreate-markdown'));
  await waitFor(() =>
    expect(mockUpdate).toHaveBeenCalledWith('card1', expect.objectContaining({ readText: { front: 'TEXT card1-front', back: 'TEXT card1-back' } })),
  );
  expect(mockRefresh).toHaveBeenCalled();
});
