import { fields, images, makeStore } from '../../../test/fixtures';
import { indexPdfAfterSave, readUnreadCards, rereadCard, ReadPdfPages } from '../../cards/readBackfill';
import { cardMarkdown } from '../../cards/cardMarkdown';
import { cardTextRecognizer } from '../../analysis/recognizer';
import { readPhotoText } from '../../analysis/readPhoto';
import { batchItem, saveBatch } from '../batchImport';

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
    }));
    const [card] = result.saved;
    await indexPdfAfterSave(store, card, readPhotoText, jest.fn(), embedded);
    await readUnreadCards(store, readPhotoText, embedded);
    await rereadCard(store, (await store.get(card.id))!, readPhotoText, embedded);
    const reopened = (await store.get(card.id))!;
    expect(reopened.readText).toEqual({ front: '', back: '', sensitive: true, pages: ['', ''] });
    expect(cardMarkdown(reopened, [])).not.toMatch(/Visa|927/);
  } finally {
    recognize.mockRestore();
  }
});
