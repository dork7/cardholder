import { fields, frontImage, image, images, makeCard, makeStore } from '../../../test/fixtures';
import { applyAnalysis, applyReadText, editField, formFor, planSave } from '../editForm';
import { rereadCard } from '../readBackfill';
import { cardMarkdown } from '../cardMarkdown';
import { base64, utf8 } from '../../crypto/bytes';

const sensitive = { front: '', back: '', sensitive: true as const };

test.each(['back-first', 'front-first'])('new card, %s: no text, no suggestion kept', (order) => {
  let s = editField(editField(formFor(null), { front: frontImage('f') }), { back: image('b') });
  const back = (st: typeof s) => applyReadText(applyAnalysis(st, { name: { value: 'Security Code 927', confidence: 1 }, tags: { value: ['Bank'], confidence: 1 } } as any, 'back'), 'back', 'Security Code 927');
  const front = (st: typeof s) => applyReadText(st, 'front', null);
  s = order === 'back-first' ? front(back(s)) : back(front(s));
  const plan: any = planSave(s.draft, { existing: null });
  expect(plan.fields.name).toBe('');
  expect(plan.fields.tags).toEqual([]);
  expect(plan.fields.readText).toEqual(sensitive);
});

test('reopen sensitive photo card, add back, save before read', () => {
  const card = makeCard({ hasBack: false, readText: sensitive });
  const s = editField(formFor(card), { back: image('b') });
  const plan: any = planSave(s.draft, { existing: card });
  expect(plan.fields.readText).toEqual(sensitive);
});

test('sensitive PDF card, new cover page, save before cover read finishes', () => {
  const card = makeCard({ hasBack: true, pdf: { pageCount: 3, coverPage: 0 }, readText: { ...sensitive, pages: ['', '', ''] } });
  const pdf = { pageCount: 3, coverPage: 2, pdfBase64: 'JVBERi0x' };
  const s = editField(formFor(card), { pdf, front: frontImage('p3') });
  const plan: any = planSave(s.draft, { existing: card });
  expect(plan.fields.readText).toEqual(sensitive);
  expect(s.sensitiveSides).toContain('pdf');
});

test('saved sensitive PDF, cover change saved unread, reindex with embedded text lacking number', async () => {
  const { store } = await makeStore();
  const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 test'));
  const card = await store.create(fields({ readText: sensitive }), { ...images('cover', true), pdf: { pdfBase64, pageCount: 2, coverPage: 0 } });
  // Probe 1: reindex directly keeps suppression
  await rereadCard(store, card, async () => 'x', async (_p, _r, onPage) => { await onPage(0, 'Security Code 927'); await onPage(1, 'Name'); });
  const a = (await store.get(card.id))!;
  expect(a.readText).toMatchObject({ sensitive: true });
  expect(cardMarkdown(a, [])).not.toContain('927');
  // Probe 2: edit form cover change saved before read
  const s = editField(formFor(a), { pdf: { pdfBase64, pageCount: 2, coverPage: 1 }, front: frontImage('p2') });
  const plan: any = planSave(s.draft, { existing: a });
  const saved = await store.update(a.id, plan.fields, plan.changes);
  expect(saved.readText).toMatchObject({ sensitive: true });
  await rereadCard(store, saved, async () => 'x', async (_p, _r, onPage) => { await onPage(0, 'Security Code 927'); await onPage(1, 'Name'); });
  const b = (await store.get(card.id))!;
  expect(b.readText).toEqual({ ...sensitive, pages: ['', ''] });
  expect(cardMarkdown(b, [])).not.toMatch(/927|Name/);
});

test('rereadCard on sensitive photo card never reads', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields({ readText: sensitive }), images('p', true));
  const read = jest.fn(async () => 'Security Code 927');
  await rereadCard(store, card, read);
  expect(read).not.toHaveBeenCalled();
  expect((await store.get(card.id))!.readText).toEqual(sensitive);
});

test('existing payment card still editable', async () => {
  const { store } = await makeStore();
  const pc = { number: '4111111111111111', network: 'Visa', cardholder: 'A B' } as any;
  const card = await store.create(fields({ name: 'Visa 1111', paymentCard: pc }), images('pc'));
  const s = editField(formFor(card), { name: 'Renamed' });
  const plan: any = planSave(s.draft, { existing: card });
  const saved = await store.update(card.id, plan.fields, plan.changes);
  expect(saved.paymentCard?.number).toBe('4111111111111111');
  expect(saved.name).toBe('Renamed');
  expect(saved.readText).toBeNull();
});
