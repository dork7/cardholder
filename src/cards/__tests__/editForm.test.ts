import { frontImage, image, makeCard } from '../../../test/fixtures';
import {
  applyAnalysis,
  applyReadText,
  draftFor,
  editField,
  firstErrorPanel,
  formFor,
  hasChanges,
  planSave,
  removeReadSide,
} from '../editForm';

const free = { existing: null };

test('a new card needs a front photo but no name', () => {
  expect(planSave(draftFor(null), free)).toEqual({ kind: 'invalid', errors: ['front-required'] });
  const front = frontImage('f');
  expect(planSave({ ...draftFor(null), front }, free)).toMatchObject({ kind: 'create', fields: { name: '' } });
});

test('a valid new card within the free limit is created', () => {
  const front = frontImage('f');
  const plan = planSave({ ...draftFor(null), name: ' Gym ', tags: ['Membership'], front }, free);
  expect(plan).toEqual({
    kind: 'create',
    fields: { name: 'Gym', expiresOn: null, remindDaysBefore: 14, tags: ['Membership'], documentKey: null, folderId: null, personId: null, readText: null, vertical: false, blurPreview: false },
    images: { front, back: null },
    newPerson: null,
  });
});

test('new documents can be created after ten', () => {
  const draft = { ...draftFor(null), name: 'Eleventh', front: frontImage('f') };
  expect(planSave(draft, { existing: null }).kind).toBe('create');
});

test('editing is never limited and sends no image changes when none were made', () => {
  const card = makeCard({ id: 'c9', name: 'Old', tags: ['Membership'], hasBack: true, backAspect: 1.5 });
  const plan = planSave({ ...draftFor(card), name: 'New' }, { existing: card });
  expect(plan).toEqual({
    kind: 'update',
    id: 'c9',
    fields: { name: 'New', expiresOn: null, remindDaysBefore: 14, tags: ['Membership'], documentKey: null, folderId: null, personId: null, readText: null, vertical: false, blurPreview: false },
    changes: {},
    newPerson: null,
  });
});

test('removing the back, and replacing it', () => {
  const card = makeCard({ hasBack: true, backAspect: 1.5 });
  const ctx = { existing: card };
  expect(planSave({ ...draftFor(card), removeBack: true }, ctx)).toMatchObject({ changes: { back: null } });
  const back = image('new-back');
  expect(planSave({ ...draftFor(card), removeBack: true, back }, ctx)).toMatchObject({ changes: { back } });
});

test('a new front photo is sent on edit', () => {
  const card = makeCard();
  const front = frontImage('new');
  expect(planSave({ ...draftFor(card), front }, { existing: card })).toMatchObject({
    changes: { front },
  });
});

test('draftFor fills from an existing card', () => {
  const card = makeCard({ name: 'Visa', tags: ['ID'], expiresOn: '2027-01-01' });
  expect(draftFor(card)).toEqual({
    name: 'Visa',
    tags: ['ID'],
    expiresOn: '2027-01-01',
    remindDaysBefore: '14',
    personId: null,
    newPersonName: null,
    front: null,
    back: null,
    removeBack: false,
    pdf: null,
    removePdf: false,
    documentKey: null,
    readText: null,
    unreadSides: ['front'],
    vertical: false,
    blurPreview: false,
  });
  expect(draftFor(makeCard({ hasBack: true })).unreadSides).toEqual(['front', 'back']);
  expect(draftFor(makeCard({ readText: { front: 'F', back: '' } })).unreadSides).toEqual([]);
});

describe('suggestions from the photo', () => {
  const guess = <T,>(value: T, confidence: number) => ({ value, confidence });

  test('fill blank fields and the tags of a new card', () => {
    const state = applyAnalysis(formFor(null), {
      name: guess('Daman', 0.6),
      expiresOn: guess('2027-12-31', 0.85),
      tags: guess(['Insurance'], 0.75),
    });
    expect(state.draft).toMatchObject({ name: 'Daman', expiresOn: '2027-12-31', tags: ['Insurance'] });
    expect(state.suggested).toEqual({ name: 0.6, expiresOn: 0.85, tags: 0.75 });
  });

  test("a stronger read (the back's MRZ) replaces a weaker suggestion; a weaker one does not", () => {
    let state = applyAnalysis(formFor(null), { expiresOn: guess('2029-01-01', 0.6) });
    state = applyAnalysis(state, { expiresOn: guess('2030-11-09', 0.95) });
    expect(state.draft.expiresOn).toBe('2030-11-09');
    state = applyAnalysis(state, { expiresOn: guess('2031-01-01', 0.85) });
    expect(state.draft.expiresOn).toBe('2030-11-09');
  });

  test('a field the user set is theirs: its tag goes and suggestions skip it', () => {
    let state = applyAnalysis(formFor(null), { name: guess('Daman', 0.6) });
    state = editField(state, { name: 'Health' });
    expect(state.suggested.name).toBeUndefined();
    state = applyAnalysis(state, { name: guess('Daman', 0.9) });
    expect(state.draft.name).toBe('Health');
  });

  test('an existing card keeps its tags and any name it has', () => {
    const card = makeCard({ name: 'Gym', tags: ['Membership'], expiresOn: null });
    const state = applyAnalysis(formFor(card), {
      name: guess('Fitness First', 0.6),
      tags: guess(['ID'], 0.95),
      expiresOn: guess('2028-06-30', 0.85),
    });
    expect(state.draft).toMatchObject({ name: 'Gym', tags: ['Membership'], expiresOn: '2028-06-30' });
  });

  test('a suggested tag gives way to a surer one, and to the tags the user picks', () => {
    let state = applyAnalysis(formFor(null), { tags: guess(['Membership'], 0.6) });
    state = applyAnalysis(state, { tags: guess(['Residency'], 0.85) });
    expect(state.draft.tags).toEqual(['Residency']);
    state = applyAnalysis(state, { tags: guess(['ID'], 0.7) });
    expect(state.draft.tags).toEqual(['Residency']);
    state = editField(state, { tags: ['Residency', 'Family'] });
    expect(state.suggested.tags).toBeUndefined();
    state = applyAnalysis(state, { tags: guess(['Passport'], 0.95) });
    expect(state.draft.tags).toEqual(['Residency', 'Family']);
  });

  test('changing a photo is not a user edit of the fields', () => {
    const state = editField(formFor(null), { front: frontImage('f') });
    expect(state.touched).toEqual([]);
  });
});

describe('text read off the card, for search', () => {
  test('each side is kept on its own; a card never read starts both blank', () => {
    let form = formFor(null);
    expect(form.draft.readText).toBeNull();
    form = applyReadText(form, 'back', 'BACK');
    expect(form.draft.readText).toEqual({ front: '', back: 'BACK' });
    form = applyReadText(form, 'front', 'FRONT');
    expect(form.draft.readText).toEqual({ front: 'FRONT', back: 'BACK' });
  });

  test('a new photo of one side replaces only that side', () => {
    const form = formFor(makeCard({ readText: { front: 'OLD FRONT', back: 'OLD BACK' } }));
    expect(applyReadText(form, 'front', 'NEW').draft.readText).toEqual({ front: 'NEW', back: 'OLD BACK' });
  });

  test('removing a side forgets its text', () => {
    const form = formFor(makeCard({ readText: { front: 'F', back: 'B' } }));
    expect(removeReadSide(form, 'back').draft.readText).toEqual({ front: 'F', back: '' });
    expect(removeReadSide(formFor(null), 'back').draft.readText).toBeNull();
  });

  test('removing a replacement that was never read leaves the card readable', () => {
    const card = makeCard({ hasBack: true, readText: { front: 'F', back: 'OLD' } });
    const replaced = editField(formFor(card), { back: image('new-back') });
    const removed = removeReadSide(replaced, 'back');
    const ctx = { existing: card };
    expect(planSave({ ...removed.draft, back: null, removeBack: true }, ctx)).toMatchObject({
      fields: { readText: { front: 'F', back: '' } },
      changes: { back: null },
    });
  });

  test('a front-only card never read is saved once its photo is read', () => {
    const card = makeCard({ hasBack: false, readText: null });
    const ctx = { existing: card };
    expect(planSave(formFor(card).draft, ctx)).toMatchObject({ fields: { readText: null } });
    expect(planSave(applyReadText(formFor(card), 'front', 'FRONT').draft, ctx)).toMatchObject({
      fields: { readText: { front: 'FRONT', back: '' } },
    });
  });

  test('a card saved before text was kept stays unread until every side is read', () => {
    const card = makeCard({ hasBack: true, readText: null });
    let form = editField(formFor(card), { back: image('new-back') });
    form = applyReadText(form, 'back', 'BACK');
    const ctx = { existing: card };
    expect(planSave(form.draft, ctx)).toMatchObject({ fields: { readText: null } });
    form = applyReadText(editField(form, { front: frontImage('new-front') }), 'front', 'FRONT');
    expect(planSave(form.draft, ctx)).toMatchObject({ fields: { readText: { front: 'FRONT', back: 'BACK' } } });
  });

  test("a new photo's text replaces the old one only once it's read; saved before that, the card is unread", () => {
    const card = makeCard({ readText: { front: 'OLD', back: '' } });
    const ctx = { existing: card };
    const form = editField(formFor(card), { front: frontImage('new') });
    expect(form.draft.readText).toEqual({ front: '', back: '' });
    expect(planSave(form.draft, ctx)).toMatchObject({ fields: { readText: null } });
    expect(planSave(applyReadText(form, 'front', 'NEW').draft, ctx)).toMatchObject({
      fields: { readText: { front: 'NEW', back: '' } },
    });
  });

  test('a new card saved before its photo is read is left for reading later', () => {
    const form = editField(formFor(null), { front: frontImage('f') });
    expect(planSave(form.draft, free)).toMatchObject({ kind: 'create', fields: { readText: null } });
    expect(planSave(applyReadText(form, 'front', 'F').draft, free)).toMatchObject({
      fields: { readText: { front: 'F', back: '' } },
    });
  });

  test('very long text is cut short', () => {
    const form = applyReadText(formFor(null), 'front', 'x'.repeat(10_000));
    expect(form.draft.readText?.front).toHaveLength(4000);
  });
});

test('reminder days are saved as a number; a cleared field means the default; a bad value blocks the save only while there is an expiry date', () => {
  const existing = makeCard({ id: 'c1', expiresOn: '2027-01-01' });
  const ctx = { existing };
  const ok = planSave({ ...draftFor(existing), remindDaysBefore: '30' }, ctx);
  expect(ok).toMatchObject({ kind: 'update', fields: { remindDaysBefore: 30 } });
  expect(planSave({ ...draftFor(existing), remindDaysBefore: '' }, ctx)).toMatchObject({ kind: 'update', fields: { remindDaysBefore: 14 } });
  expect(planSave({ ...draftFor(existing), remindDaysBefore: '0' }, ctx)).toEqual({ kind: 'invalid', errors: ['bad-reminder'] });
  const noExpiry = planSave({ ...draftFor(existing), expiresOn: null, remindDaysBefore: '' }, ctx);
  expect(noExpiry).toMatchObject({ kind: 'update', fields: { remindDaysBefore: 14 } });
});

describe('unsaved changes', () => {
  test('a fresh form has none, an edit has some, and undoing the edit takes them away', () => {
    const start = formFor(makeCard({ name: 'Gym' }));
    expect(hasChanges(start.draft, start.draft)).toBe(false);
    const renamed = editField(start, { name: 'Gym pass' });
    expect(hasChanges(start.draft, renamed.draft)).toBe(true);
    expect(hasChanges(start.draft, editField(renamed, { name: 'Gym' }).draft)).toBe(false);
  });

  test('a new photo counts', () => {
    const start = formFor(null);
    expect(hasChanges(start.draft, editField(start, { front: frontImage('f') }).draft)).toBe(true);
  });

  test('text read off the photos does not count on its own', () => {
    const start = formFor(makeCard({ readText: null }));
    expect(hasChanges(start.draft, applyReadText(start, 'front', 'GYM 123').draft)).toBe(false);
  });
});

test('a failed save points at the highest panel with an error', () => {
  expect(firstErrorPanel([])).toBeUndefined();
  expect(firstErrorPanel(['bad-reminder'])).toBe('expiry');
  expect(firstErrorPanel(['bad-reminder', 'name-too-long'])).toBe('details');
  expect(firstErrorPanel(['bad-expiry', 'front-required'])).toBe('photos');
});

describe('a document a payment number was seen on', () => {
  const sensitive = { front: '', back: '', sensitive: true as const };

  test('stays suppressed until every picture is replaced, then is read again after saving', () => {
    const card = makeCard({ hasBack: true, readText: sensitive });
    let state = applyReadText(editField(formFor(card), { back: image('b') }), 'back', 'Security Code 927');
    expect(state.draft.readText).toEqual(sensitive);
    expect(applyAnalysis(state, { name: { value: 'Security Code 927', confidence: 1 } }, 'back')).toBe(state);
    state = editField(state, { front: frontImage('f') });
    expect(state.sensitiveSides).toEqual([]);
    expect(state.draft.readText).toBeNull();
    state = applyReadText(applyReadText(state, 'front', 'Gym'), 'back', 'Member');
    expect(planSave(state.draft, { existing: card })).toMatchObject({ fields: { readText: { front: 'Gym', back: 'Member' } } });
  });

  test('replacing only the front keeps the saved back suppressed', () => {
    const card = makeCard({ hasBack: true, readText: sensitive });
    const state = applyReadText(editField(formFor(card), { front: frontImage('f') }), 'front', 'Gym');
    expect(planSave(state.draft, { existing: card })).toMatchObject({ fields: { readText: sensitive } });
  });

  test('a picture left over when the rest are replaced is read again after saving, not saved blank', () => {
    const card = makeCard({ hasBack: true, readText: sensitive });
    const form = { ...formFor(card), sensitiveSides: ['front' as const] };
    const state = applyReadText(editField(form, { front: frontImage('f') }), 'front', 'Gym');
    expect(planSave(state.draft, { existing: card })).toMatchObject({ fields: { readText: null } });
  });

  test('a new cover page of the same PDF keeps its pages suppressed', () => {
    const card = makeCard({ hasBack: true, pdf: { pageCount: 3, coverPage: 0 }, readText: sensitive });
    const pdf = { pageCount: 3, coverPage: 2, pdfBase64: 'JVBERi0x' };
    const state = applyReadText(editField(editField(formFor(card), { back: image('b') }), { pdf, front: frontImage('p3') }),
      'front', 'Visa');
    expect(state.draft.readText).toEqual(sensitive);
  });
});
