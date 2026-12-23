import { fields, frontImage, image, images, makeCard, makeStore } from '../../../test/fixtures';
import { applyAnalysis, applyReadText, confirmPaymentNumber, editField, formFor, pendingPaymentNumber, planSave } from '../editForm';
import { cardMarkdown } from '../cardMarkdown';

const sensitive = { front: '', back: '', sensitive: true as const };
const back927 = { name: { value: 'Security Code 927', confidence: 1 }, tags: { value: ['Bank'], confidence: 1 }, expiresOn: { value: '2029-01-31', confidence: 0.9 }, documentKey: 'a'.repeat(64) } as any;
const num = { paymentCard: { number: { value: '4111 1111 1111 1111', confidence: 1 } } } as any;

test.each(['back-first', 'front-first'])('new card %s: confirm -> number-only payment card, no OCR', async (order) => {
  let s = editField(editField(formFor(null), { front: frontImage('f') }), { back: image('b') });
  const b = (st: typeof s) => applyReadText(applyAnalysis(st, back927, 'back'), 'back', 'Security Code 927');
  const f = (st: typeof s) => applyReadText(applyAnalysis(st, num, 'front'), 'front', '');
  s = order === 'back-first' ? f(b(s)) : b(f(s));
  const n = pendingPaymentNumber(s)!;
  expect(n).toBe('4111111111111111');
  const plan: any = planSave(confirmPaymentNumber(s.draft, n), { existing: null });
  expect(plan.fields.name).toBe('');
  expect(plan.fields.tags).toEqual([]);
  expect(plan.fields.expiresOn).toBeNull();
  expect(plan.fields.readText).toBeNull();
  const { store } = await makeStore();
  const saved = await store.create(plan.fields, plan.images);
  expect(saved.paymentCard).toEqual({ number: '4111111111111111' });
  expect(saved.readText).toBeNull();
  expect(cardMarkdown(saved, [])).not.toMatch(/927|4111 1111|411111111111/);
});

test('a suppressed card reopened with a back added takes no suggestions from it', () => {
  const card = makeCard({ name: '', expiresOn: null, hasBack: false, readText: sensitive });
  let s = editField(formFor(card), { back: image('b') });
  s = applyReadText(applyAnalysis(s, back927, 'back'), 'back', 'Security Code 927');
  const plan: any = planSave(s.draft, { existing: card });
  expect(plan.fields).toMatchObject({ name: '', expiresOn: null, tags: card.tags, readText: sensitive, documentKey: card.documentKey });
});


describe('when suppression clears', () => {
  test('replacing only some pictures keeps the document suppressed', () => {
    const card = makeCard({ name: '', expiresOn: null, hasBack: true, readText: sensitive });
    const s = applyReadText(applyAnalysis(editField(formFor(card), { front: frontImage('f') }), back927, 'front'), 'front', 'Gym');
    expect(planSave(s.draft, { existing: card })).toMatchObject({ fields: { name: '', readText: sensitive } });
  });

  test('a cover page of the same PDF keeps it suppressed; a new PDF clears it', () => {
    const card = makeCard({ hasBack: false, pdf: { pageCount: 2, coverPage: 0 }, readText: { ...sensitive, pages: ['', ''] } });
    const cover = editField(formFor(card), { pdf: { pageCount: 2, coverPage: 1, pdfBase64: 'JVBERi0x' }, front: frontImage('p2') });
    expect(cover.draft.readText).toMatchObject({ sensitive: true });
    const fresh = editField(formFor(card), { pdf: { pageCount: 1, coverPage: 0, pdfBase64: 'JVBERi0y' }, front: frontImage('n'), back: null, removePdf: false });
    expect(fresh.suppressed).toEqual([]);
    expect(fresh.draft.readText).toBeNull();
  });

  test('once every picture is replaced and read without a number, text and suggestions return', () => {
    const card = makeCard({ name: '', expiresOn: null, hasBack: true, readText: sensitive });
    let s = editField(editField(formFor(card), { front: frontImage('f') }), { back: image('b') });
    expect(s.draft.readText).toBeNull();
    s = applyReadText(applyAnalysis(s, { name: { value: 'Gym', confidence: 1 } } as any, 'front'), 'front', 'Gym');
    s = applyReadText(s, 'back', 'Member');
    const plan: any = planSave(s.draft, { existing: card });
    expect(plan.fields).toMatchObject({ name: 'Gym', readText: { front: 'Gym', back: 'Member' } });
    expect(plan.fields.readText.sensitive).toBeUndefined();
  });

  test('a number on a replacement picture goes through confirmation instead', () => {
    const card = makeCard({ hasBack: false, readText: sensitive });
    const s = applyAnalysis(editField(formFor(card), { front: frontImage('f') }), num, 'front');
    expect(pendingPaymentNumber(s)).toBe('4111111111111111');
  });

  test('saving before the replacements are read leaves the card for the background reader', () => {
    const card = makeCard({ hasBack: false, readText: sensitive });
    const s = editField(formFor(card), { front: frontImage('f') });
    expect(planSave(s.draft, { existing: card })).toMatchObject({ fields: { readText: null } });
  });
});
