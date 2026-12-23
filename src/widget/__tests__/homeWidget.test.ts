import { makeCard } from '../../../test/fixtures';
import { strings } from '../../strings';
import { MAX_WIDGET_CARDS } from '../../config';
import { planWidget } from '../homeWidget';

const now = new Date(2026, 10, 1, 12);

test('shows the pinned cards in their pinned order, never the others', () => {
  const cards = [
    makeCard({ id: 'b', name: 'Bank', tags: [], pinned: true, position: 1 }),
    makeCard({ id: 'x', name: 'Not pinned' }),
    makeCard({ id: 'a', name: 'Emirates ID', tags: ['ID'], pinned: true, position: 0 }),
  ];
  expect(planWidget(cards, false, now)).toEqual({
    locked: false,
    cards: [
      { id: 'a', name: 'Emirates ID', note: 'ID', warn: false, blur: false },
      { id: 'b', name: 'Bank', note: '', warn: false, blur: false },
    ],
  });
});

test('limits the snapshot to the largest grid', () => {
  const cards = Array.from({ length: MAX_WIDGET_CARDS + 2 }, (_, i) => makeCard({ id: `c${i}`, name: `Card ${i}`, pinned: true, position: i }));
  expect(planWidget(cards, false, now).cards).toHaveLength(MAX_WIDGET_CARDS);
});

test('a card close to expiry says when, as a date that stays right until the app next runs', () => {
  const soon = makeCard({ id: 's', pinned: true, expiresOn: '2026-11-20' });
  const gone = makeCard({ id: 'g', pinned: true, position: 1, expiresOn: '2026-10-01' });
  const later = makeCard({ id: 'l', pinned: true, position: 2, expiresOn: '2028-01-01', tags: ['Insurance'] });
  const [s, g, l] = planWidget([soon, gone, later], false, now).cards;
  expect(s).toMatchObject({ note: strings.card.expiresOn('Nov 20, 2026'), warn: true });
  expect(g).toMatchObject({ note: strings.widget.expired('Oct 1, 2026'), warn: true });
  expect(l).toMatchObject({ note: 'Insurance', warn: false });
});

test('an unnamed card goes by its first tag, as everywhere else', () => {
  expect(planWidget([makeCard({ id: 'u', name: '', tags: ['Insurance'], pinned: true })], false, now).cards[0].name).toBe('Insurance');
  expect(planWidget([makeCard({ id: 'u', name: '', tags: [], pinned: true })], false, now).cards[0].name).toBe(strings.card.unnamed);
});

test('the home grid retains its document with app lock and respects preview blur', () => {
  const cards = [makeCard({ id: 'a', name: 'Emirates ID', pinned: true, blurPreview: true })];
  expect(planWidget(cards, true, now)).toEqual({
    locked: true,
    cards: [{ id: 'a', name: 'Emirates ID', note: '', warn: false, blur: true }],
  });
});
