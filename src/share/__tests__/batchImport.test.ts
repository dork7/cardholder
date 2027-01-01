import { fields, frontImage, images, makeStore } from '../../../test/fixtures';
import { indexPdfAfterSave, readUnreadCards, rereadCard, ReadPdfPages } from '../../cards/readBackfill';
import { cardMarkdown } from '../../cards/cardMarkdown';
import { cardTextRecognizer } from '../../analysis/recognizer';
import { readPhotoText } from '../../analysis/readPhoto';
import { applyNameSuggestion, batchItem, isPickerCopyName, saveBatch, reviewPhoto, applyReview } from '../batchImport';

jest.mock('../../analysis/readPhoto', () => ({ ...jest.requireActual('../../analysis/readPhoto'), canReadText: true }));
jest.mock('react-native-image-crop-picker', () => ({ openPicker: jest.fn() }));

const sample = (name: string, tags = '') => batchItem({ path: `file:///tmp/${name}.jpg`, fileName: `${name}.jpg`, mimeType: 'image/jpeg' },
  { tags, personId: null, spaceId: 'travel' });

test('keeps failures in review and saves subsequent files with their own fields', async () => {
  const { store } = await makeStore();
  const progress = jest.fn();
  const result = await saveBatch(store, [sample('one'), sample('broken'), sample('three', 'Trip, Health')], progress,
    async (item) => {
      if (item.name === 'broken') throw new Error('Unreadable photo');
      return images(item.name);
    });
  expect(result.saved.map((item) => item.name)).toEqual(['one', 'three']);
  expect(result.failed).toEqual(new Set(['file:///tmp/broken.jpg']));
  expect(progress.mock.calls).toEqual([[1], [2], [3]]);
  expect(await store.get(result.saved[1].id)).toMatchObject({ spaceId: 'travel', tags: ['Trip', 'Health'] });
});

test('saves every file after ten existing documents', async () => {
  const { store } = await makeStore();
  for (let i = 0; i < 10 - 1; i++) await store.create(fields(), images('existing'));
  const read = jest.fn(async () => images('new'));
  const result = await saveBatch(store, [sample('one'), sample('two')], () => {}, read);
  expect(result.saved).toHaveLength(2);
  expect(result.attempted).toBe(2);
  expect(read).toHaveBeenCalledTimes(2);
  expect(await store.count()).toBe(11);
});

test('one Space applies to the whole batch while names and tags remain per file', async () => {
  const { store } = await makeStore();
  const first = sample('one', 'Identity');
  const second = { ...sample('two', 'Travel'), spaceId: 'home' as const };
  const result = await saveBatch(store, [first, second], () => {}, async (item) => images(item.name));
  expect(result.saved).toHaveLength(2);
  expect(result.saved.map(({ name, tags, spaceId }) => ({ name, tags, spaceId }))).toEqual([
    { name: 'one', tags: ['Identity'], spaceId: 'travel' },
    { name: 'two', tags: ['Travel'], spaceId: 'travel' },
  ]);
});

test('batch import asks per payment photo and keeps a declined file out of storage', async () => {
  const { store } = await makeStore();
  const number = '4111111111111111';
  const recognize = jest.spyOn(cardTextRecognizer, 'recognize').mockResolvedValue({
    lines: [number, 'CVV 123', 'VALID THRU 04/31'].map((text) => ({
      text, confidence: 1, box: { x: 0, y: 0, width: 1, height: 1 },
    })),
  });
  const confirm = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  try {
    const result = await saveBatch(store, [sample('first'), sample('second')], () => {},
      async (item) => images(item.name), undefined, confirm);
    expect(confirm.mock.calls).toEqual([[number], [number]]);
    expect(result.failed).toEqual(new Set(['file:///tmp/first.jpg']));
    expect(await store.count()).toBe(1);
    expect(result.saved[0].paymentCard).toEqual({ number });
    expect(result.saved[0]).toMatchObject({ name: 'second', readText: null, expiresOn: null });
  } finally {
    recognize.mockRestore();
  }
});

test('a payment number on the rendered cover suppresses even an incomplete PDF text layer', async () => {
  const { store } = await makeStore();
  const photos = images('cover', true);
  const recognize = jest.spyOn(cardTextRecognizer, 'recognize').mockImplementation(async (jpeg) => ({
    lines: [{ text: jpeg === photos.front.jpegBase64 ? '4111 1111 1111 1111' : '927',
      confidence: 1, box: { x: 0, y: 0, width: 1, height: 1 } }],
  }));
  const embedded: ReadPdfPages = async (_pdf, _read, onPage) => {
    await onPage(0, 'Visa');
    await onPage(1, '927');
  };
  try {
    const result = await saveBatch(store, [sample('scan')], () => {}, async () => ({
      ...photos, pdf: { pdfBase64: 'JVBERi0x', pageCount: 2, coverPage: 0 },
    }), undefined, async () => true);
    const [card] = result.saved;
    await indexPdfAfterSave(store, card, readPhotoText, jest.fn(), embedded);
    await readUnreadCards(store, readPhotoText, embedded);
    await rereadCard(store, (await store.get(card.id))!, readPhotoText, embedded);
    const reopened = (await store.get(card.id))!;
    expect(reopened.paymentCard).toEqual({ number: '4111111111111111' });
    expect(reopened.readText).toBeNull();
    expect(cardMarkdown(reopened, [])).not.toMatch(/Visa|927/);
  } finally {
    recognize.mockRestore();
  }
});

const reads = (...texts: string[]) => jest.spyOn(cardTextRecognizer, 'recognize').mockResolvedValue({
  lines: texts.map((text, i) => ({ text, confidence: 1, box: { x: 0, y: i * 0.1, width: 1, height: 0.1 } })),
});
const unnamed = () => ({ ...sample('unnamed'), name: '', cropped: frontImage('unnamed') });

describe('photo picker copy names', () => {
  const now = 1798144701828;
  test.each([
    [`${now}.jpg`, true],
    [`${now - 60_000}.JPEG`, true],
    [`${now - 23 * 60 * 60 * 1000}.png`, true],
    // Real names, including numbers that are not the moment of picking, are kept.
    ['City Library.jpg', false],
    ['IMG_20261225_101500.jpg', false],
    [`${now}`, false],
    [`${Math.floor(now / 1000)}.jpg`, false],
    ['1500000000000.jpg', false],
    [`${now - 2 * 24 * 60 * 60 * 1000}.jpg`, false],
    [`${now + 60 * 60 * 1000}.jpg`, false],
    [`${now}1.jpg`, false],
    [undefined, false],
  ])('%s → %s', (fileName, expected) => {
    expect(isPickerCopyName(fileName, now)).toBe(expected);
  });
});

test('a suggestion fills a blank name the user has not touched and never replaces their typing', () => {
  const blank = unnamed();
  expect(applyNameSuggestion(blank, 'City Library')).toMatchObject({ name: 'City Library', nameSuggested: true });
  expect(applyNameSuggestion(blank, '  ')).toBe(blank);
  expect(applyNameSuggestion(blank, undefined)).toBe(blank);
  const typed = { ...blank, name: 'My card', nameEdited: true };
  expect(applyNameSuggestion(typed, 'City Library')).toBe(typed);
  const cleared = { ...blank, nameEdited: true };
  expect(applyNameSuggestion(cleared, 'City Library')).toBe(cleared);
  expect(applyNameSuggestion(sample('test-library'), 'City Library').name).toBe('test-library');
});

test('suggests the name the single-photo editor reads off the photo, and none for a payment card', async () => {
  reads('CITY LIBRARY', 'Member 4821');
  expect((await reviewPhoto(unnamed())).name?.value).toBe('City Library');
  reads('4111 1111 1111 1111', 'CITY BANK');
  expect((await reviewPhoto(unnamed())).name?.value).toBeUndefined();
  jest.spyOn(cardTextRecognizer, 'recognize').mockRejectedValue(new Error('OCR failed'));
  expect((await reviewPhoto(unnamed())).name?.value).toBeUndefined();
  jest.restoreAllMocks();
});

test('saving an untouched blank name uses the name read off the photo, never over a cleared one', async () => {
  const { store } = await makeStore();
  reads('CITY LIBRARY');
  try {
    const untouched = unnamed();
    const cleared = { ...unnamed(), file: { ...untouched.file, path: 'file:///tmp/cleared.jpg' }, nameEdited: true };
    const typed = { ...unnamed(), file: { ...untouched.file, path: 'file:///tmp/typed.jpg' }, name: 'My card', nameEdited: true };
    const result = await saveBatch(store, [untouched, cleared, typed], () => {}, async (item) => images(item.file.path));
    expect(result.saved.map(({ name }) => name)).toEqual(['City Library', '', 'My card']);
  } finally {
    jest.restoreAllMocks();
  }
});

test('batch expiry, tags and document identity survive saving, including explicit clears', async () => {
  const { store } = await makeStore();
  const analysis = { expiresOn: { value: '2032-12-25', confidence: 1 }, documentType: { value: 'Travel', confidence: 1 },
    documentKey: 'a'.repeat(64) };
  const draft = applyReview(sample('Pass'), analysis, []);
  const cleared = applyReview({ ...sample('Other'), tagsEdited: true, expiresOn: null }, { ...analysis, documentKey: undefined }, []);
  const { saved } = await saveBatch(store, [draft, cleared], jest.fn(), async (item) => images(item.name));
  expect(saved[0]).toMatchObject({ expiresOn: '2032-12-25', tags: ['Travel'], documentKey: analysis.documentKey });
  expect(saved[1]).toMatchObject({ expiresOn: null, tags: [] });
});

test('a matching reverse waits for a choice, then attaches without replacing the front', async () => {
  const { store } = await makeStore();
  const front = await store.create(fields({ name: 'Sample National ID', readText: { front: 'Alpha', back: '' } }), images('front'));
  const back = sample('Sample National Id– Back');
  const read = async () => images('reverse');
  const first = await saveBatch(store, [back], jest.fn(), read);
  expect(first.conflicts.get(back.file.path)?.id).toBe(front.id);
  const attached = await saveBatch(store, [{ ...back, decision: { id: front.id, action: 'back' } }], jest.fn(), read);
  expect(attached.saved[0]).toMatchObject({ id: front.id, hasBack: true, readText: { front: 'Alpha' } });
  expect(await store.count()).toBe(1);
  const kept = await saveBatch(store, [{ ...back, decision: { id: front.id, action: 'keep' } }], jest.fn(), read);
  expect(kept.saved[0].id).not.toBe(front.id);
});

test('a second matching item in the same batch stays in review', async () => {
  const { store } = await makeStore();
  const result = await saveBatch(store, [sample('Library'), sample('Library - Back')], jest.fn(), async (item) => images(item.name));
  expect(result.conflicts.size).toBe(1);
  expect(await store.count()).toBe(1);
});
