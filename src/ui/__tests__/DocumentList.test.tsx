import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { makeCard } from '../../../test/fixtures';
import { DocumentRows, PinnedPanels } from '../DocumentList';
import { palettes } from '../theme';

jest.mock('../../hooks/useCardImage', () => ({ useCardImage: () => null }));
let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true, default: () => mockScheme,
}));

test.each(['light', 'dark'] as const)('document library panels use one opaque %s surface', async (scheme) => {
  mockScheme = scheme;
  const card = makeCard({ id: 'passport', name: 'Passport', pinned: true });
  await render(<>
    <PinnedPanels cards={[card]} onOpen={() => {}} />
    <DocumentRows cards={[{ ...card, id: 'visa', pinned: false }]} onOpen={() => {}} />
  </>);
  expect(StyleSheet.flatten(screen.getByTestId('pinned-panel-surface-passport').props.style).backgroundColor).toBe(palettes[scheme].surface);
  expect(StyleSheet.flatten(screen.getByTestId('document-rows').props.style).backgroundColor).toBe(palettes[scheme].surface);
  for (const panel of ['pinned-panel-surface-passport', 'document-rows']) {
    const surface = screen.getByTestId(panel);
    expect(StyleSheet.flatten(surface.props.style).elevation).toBe(0);
  }
});

test.each(['light', 'dark'] as const)('while selecting, each row and panel shows a check mark, not only a tint (%s)', async (scheme) => {
  mockScheme = scheme;
  const theme = palettes[scheme];
  const passport = makeCard({ id: 'passport', name: 'Passport', pinned: true });
  const visa = makeCard({ id: 'visa', name: 'Visa' });
  const props = { onOpen: () => {}, onToggle: () => {}, selecting: true, selected: new Set(['passport']) };
  await render(<>
    <PinnedPanels cards={[passport]} {...props} />
    <DocumentRows cards={[visa]} {...props} />
  </>);
  const chosen = StyleSheet.flatten(screen.getByTestId('select-mark-passport', { includeHiddenElements: true }).props.style);
  const open = StyleSheet.flatten(screen.getByTestId('select-mark-visa', { includeHiddenElements: true }).props.style);
  expect(chosen).toMatchObject({ backgroundColor: theme.accent, borderColor: theme.accent });
  expect(open).toMatchObject({ backgroundColor: 'transparent', borderColor: theme.rosette });
  expect(screen.getByTestId('row-visa').props.accessibilityState).toEqual({ selected: false });
});

test('outside selection there is no check mark', async () => {
  await render(<DocumentRows cards={[makeCard({ id: 'visa' })]} onOpen={() => {}} />);
  expect(screen.queryByTestId('select-mark-visa', { includeHiddenElements: true })).toBeNull();
});
