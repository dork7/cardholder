import { fields, images, makeStore } from '../../../test/fixtures';
import { readPhotoText } from '../../analysis/readPhoto';
import { cardTextRecognizer } from '../../analysis/recognizer';
import { base64, utf8 } from '../../crypto/bytes';
import { indexPdfAfterSave, readUnreadCards, ReadPdfPages, rereadCard, rereadCards } from '../readBackfill';
import { cardMarkdown } from '../cardMarkdown';
import { searchDocumentDetails } from '../documentSearch';

// The fixtures' "JPEGs" are markers like JPEG:a; the fake reader returns the marker as the card's text.
const fakeRead = async (jpegBase64: string) => utf8.decode(base64.decode(jpegBase64)).replace('JPEG:', 'TEXT ');

test('reads each card saved without text, front and back, once', async () => {
  const { store } = await makeStore();
  const old = await store.create(fields({ name: 'Old' }), images('old', true));
  const done = await store.create(fields({ name: 'Read', readText: { front: 'KEEP', back: '' } }), images('done'));
  const read = jest.fn(fakeRead);

  expect(await readUnreadCards(store, read)).toBe(1);
  expect((await store.get(old.id))?.readText).toEqual({ front: 'TEXT old', back: 'TEXT old-back' });
  expect((await store.get(done.id))?.readText).toEqual({ front: 'KEEP', back: '' });
  expect((await store.get(old.id))?.name).toBe('Old');

  read.mockClear();
  expect(await readUnreadCards(store, read)).toBe(0);
  expect(read).not.toHaveBeenCalled();
});

test('a card with nothing readable is still marked as read, so it is not read every launch', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields(), images('blank'));
  await readUnreadCards(store, async () => '');
  expect((await store.get(card.id))?.readText).toEqual({ front: '', back: '' });
});

test('a card the user edits while it is being read is left alone', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields({ name: 'Before' }), images('a'));
  await readUnreadCards(store, async (jpeg) => {
    await store.update(card.id, fields({ name: 'Edited meanwhile' }));
    return fakeRead(jpeg);
  });
  const after = await store.get(card.id);
  expect(after?.name).toBe('Edited meanwhile');
  expect(after?.readText).toBeNull();
});

test('one card failing does not stop the others', async () => {
  const { store } = await makeStore();
  const bad = await store.create(fields({ name: 'Bad' }), images('bad'));
  const good = await store.create(fields({ name: 'Good' }), images('good'));
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const updated = await readUnreadCards(store, async (jpeg) => {
    if (jpeg === images('bad').front.jpegBase64) throw new Error('OCR failed');
    return fakeRead(jpeg);
  });
  warn.mockRestore();
  expect(updated).toBe(1);
  expect((await store.get(good.id))?.readText?.front).toBe('TEXT good');
  expect((await store.get(bad.id))?.readText).toBeNull();
});

test('an older PDF with only cover text is backfilled once and an edit cancels stale page reading', async () => {
  const { store } = await makeStore();
  const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 test'));
  const card = await store.create(fields({ name: 'Policy', readText: { front: 'COVER', back: '' } }),
    { ...images('cover'), pdf: { pdfBase64, pageCount: 3, coverPage: 0 } });
  const photo = await store.create(fields({ readText: { front: 'PHOTO', back: '' } }), images('photo'));
  const read = jest.fn(async (jpeg: string) => jpeg);
  let pagesRead = 0;
  const readPdfPages: ReadPdfPages = async (_pdf, _read, onPage, cancelled) => {
    for (const [index, text] of ['COVER', 'TERMS', 'Z8Q4'].entries()) {
      if (cancelled()) break;
      pagesRead++;
      await onPage(index, text);
    }
  };
  expect(await readUnreadCards(store, read, readPdfPages)).toBe(1);
  expect((await store.get(card.id))?.readText?.pages?.[2]).toBe('Z8Q4');
  expect(await readUnreadCards(store, read, readPdfPages)).toBe(0);
  expect(pagesRead).toBe(3);
  expect(read).not.toHaveBeenCalled();
  expect((await store.get(photo.id))?.readText).toEqual({ front: 'PHOTO', back: '' });

  const fresh = (await store.get(card.id))!;
  const staleRead: ReadPdfPages = async (_pdf, _read, onPage, cancelled) => {
    await store.update(card.id, fields({ name: 'Edited' }));
    await onPage(0, 'OLD');
    expect(cancelled()).toBe(true);
  };
  expect(await rereadCard(store, fresh, read, staleRead)).toBe(false);
  expect((await store.get(card.id))?.name).toBe('Edited');
});

test('background backfill reports progress and stops before reading another PDF page', async () => {
  const { store } = await makeStore();
  const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 test'));
  const card = await store.create(fields({ name: 'Old PDF', readText: { front: 'COVER', back: '' } }),
    { ...images('cover'), pdf: { pdfBase64, pageCount: 3, coverPage: 0 } });
  const progress: string[] = [];
  let stopped = false;
  let rendered = 0;
  const readPdfPages: ReadPdfPages = async (_pdf, read, onPage, cancelled) => {
    for (let index = 0; index < 3; index++) {
      if (cancelled()) break;
      rendered++;
      await onPage(index, await read(`PAGE ${index}`));
    }
  };
  const updated = await readUnreadCards(store, async (jpeg) => {
    stopped = true;
    return jpeg;
  }, readPdfPages, (done, total) => progress.push(`${done}/${total}`), () => stopped);
  expect(updated).toBe(0);
  expect(rendered).toBe(1);
  expect(progress).toEqual(['0/1']);
  expect((await store.get(card.id))?.readText).toEqual({ front: 'COVER', back: '' });
});

describe('Recreate .md', () => {
  test('reads every PDF page and finds a word that appears only on page 3', async () => {
    const { store } = await makeStore();
    const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 test'));
    const card = await store.create(fields({ name: 'Policy', readText: { front: 'OLD', back: '' } }),
      { ...images('cover', true), pdf: { pdfBase64, pageCount: 3, coverPage: 0 } });
    const readPdfPages: ReadPdfPages = async (_pdf, _read, onPage) => {
      for (const [index, text] of ['COVER', 'TERMS', 'Renewal code Z8Q4'].entries()) await onPage(index, text);
    };
    expect(await rereadCard(store, card, async (jpeg) => jpeg, readPdfPages)).toBe(true);
    const updated = (await store.get(card.id))!;
    expect(updated.readText?.pages).toEqual(['COVER', 'TERMS', 'Renewal code Z8Q4']);
    expect(cardMarkdown(updated, [])).toContain('Renewal code Z8Q4');
    expect(await searchDocumentDetails([updated], [], 'Z8Q4', new Set())).toEqual([updated]);
  });

  test('reads a document again even if it was read before, replacing its text', async () => {
    const { store } = await makeStore();
    const card = await store.create(fields({ name: 'Visa', readText: { front: 'OLD', back: '' } }), images('visa', true));
    expect(await rereadCard(store, card, fakeRead)).toBe(true);
    const after = await store.get(card.id);
    expect(after?.readText).toEqual({ front: 'TEXT visa', back: 'TEXT visa-back' });
    expect(after?.name).toBe('Visa');
  });

  test('several at once: each is read, and one failing does not stop the others', async () => {
    const { store } = await makeStore();
    const a = await store.create(fields({ name: 'A' }), images('a'));
    const b = await store.create(fields({ name: 'B' }), images('b'));
    const c = await store.create(fields({ name: 'C' }), images('c'));
    const progress: number[] = [];
    const read = async (jpeg: string) => {
      if ((await fakeRead(jpeg)) === 'TEXT b') throw new Error('unreadable');
      return fakeRead(jpeg);
    };
    expect(await rereadCards(store, [a, b, c], read, (n) => progress.push(n))).toBe(1);
    expect(progress).toEqual([1, 2, 3]);
    expect((await store.get(a.id))?.readText?.front).toBe('TEXT a');
    expect((await store.get(b.id))?.readText).toBeNull();
    expect((await store.get(c.id))?.readText?.front).toBe('TEXT c');
  });

  test('a document edited while it is read keeps the edit, and counts as not done', async () => {
    const { store } = await makeStore();
    const card = await store.create(fields({ name: 'Before' }), images('a'));
    const read = async (jpeg: string) => {
      await store.update(card.id, fields({ name: 'Edited' }));
      return fakeRead(jpeg);
    };
    expect(await rereadCards(store, [card], read)).toBe(1);
    expect((await store.get(card.id))?.name).toBe('Edited');
  });
});

test('a newly saved PDF gains searchable text from its later pages without another save', async () => {
  const { store } = await makeStore();
  const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 test'));
  const card = await store.create(fields({ name: 'Policy' }),
    { ...images('cover', true), pdf: { pdfBase64, pageCount: 3, coverPage: 0 } });
  const refresh = jest.fn(async () => {});
  await indexPdfAfterSave(store, card, async (jpeg) => jpeg, refresh,
    async (_pdf, _read, onPage) => {
      for (const [i, text] of ['COVER', 'TERMS', 'Z8Q4'].entries()) await onPage(i, text);
    });
  expect((await store.get(card.id))?.readText?.pages?.[2]).toBe('Z8Q4');
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('a same-length replacement invalidates the old page text while metadata edits retain freshly indexed pages', async () => {
  const { store } = await makeStore();
  const pdf = (name: string) => ({
    pdfBase64: base64.encode(utf8.encode(`%PDF-1.7 ${name}`)), pageCount: 3, coverPage: 0,
  });
  const first = await store.create(fields({ name: 'Policy' }), { ...images('cover'), pdf: pdf('old') });
  const readPages: ReadPdfPages = async (source, _read, onPage) => {
    const data = utf8.decode(base64.decode(source.pdfBase64));
    for (const [index, text] of ['Cover', 'Terms', data.endsWith('old') ? 'ORIGINAL' : 'REPLACEMENT'].entries()) {
      await onPage(index, text);
    }
  };
  await indexPdfAfterSave(store, first, fakeRead, async () => {}, readPages);
  const renamed = await store.update(first.id, fields({ name: 'Renamed' }));
  expect(renamed.readText?.pages?.[2]).toBe('ORIGINAL');

  const replacement = await store.update(first.id, fields({ name: renamed.name, readText: renamed.readText }), { pdf: pdf('new') });
  expect(replacement.readText?.pages).toBeUndefined();
  expect(await searchDocumentDetails([replacement], [], 'ORIGINAL', new Set())).toEqual([]);
  await indexPdfAfterSave(store, replacement, fakeRead, async () => {}, readPages);
  const fresh = (await store.get(first.id))!;
  expect(fresh.readText?.pages?.[2]).toBe('REPLACEMENT');
  expect(cardMarkdown(fresh, [])).not.toContain('ORIGINAL');
});

test('overlapping PDF reads share the same indexing work', async () => {
  const { store } = await makeStore();
  const pdf = { pdfBase64: base64.encode(utf8.encode('%PDF-1.7 test')), pageCount: 1, coverPage: 0 };
  const card = await store.create(fields(), { ...images('cover'), pdf });
  const read: ReadPdfPages = jest.fn(async (_pdf, _read, onPage) => { await onPage(0, 'COVER'); });
  expect(await Promise.all([
    readUnreadCards(store, fakeRead, read),
    rereadCard(store, card, fakeRead, read),
  ])).toEqual([1, true]);
  expect(read).toHaveBeenCalledTimes(1);
});

test.each([true, false])('reindexing clears both sides if either contains a payment number, front: %s', async (front) => {
  const { store } = await makeStore();
  const photos = images('payment', true);
  const card = await store.create(fields({ readText: { front: 'OLD', back: '123' } }), photos);
  const recognize = jest.spyOn(cardTextRecognizer, 'recognize').mockImplementation(async (jpeg) => ({
    lines: [{ text: (jpeg === photos.front.jpegBase64) === front ? '4111 1111 1111 1111' : '123',
      confidence: 1, box: { x: 0, y: 0, width: 1, height: 1 } }],
  }));
  try {
    await rereadCard(store, card, readPhotoText);
  } finally {
    recognize.mockRestore();
  }
  const updated = (await store.get(card.id))!;
  expect(updated.readText).toEqual({ front: '', back: '', sensitive: true });
  expect(cardMarkdown(updated, [])).not.toContain('123');
  expect(await searchDocumentDetails([updated], [], '123', new Set())).toEqual([]);
});

test('a payment number in embedded PDF text suppresses every page when reindexing', async () => {
  const { store } = await makeStore();
  const pdfBase64 = base64.encode(utf8.encode('%PDF-1.7 test'));
  const card = await store.create(fields(), { ...images('cover', true), pdf: { pdfBase64, pageCount: 2, coverPage: 0 } });
  await rereadCard(store, card, fakeRead, async (_pdf, _read, onPage) => {
    await onPage(0, '123');
    await onPage(1, '4111 1111 1111 1111');
  });
  expect((await store.get(card.id))?.readText).toEqual({ front: '', back: '', sensitive: true, pages: ['', ''] });
});
