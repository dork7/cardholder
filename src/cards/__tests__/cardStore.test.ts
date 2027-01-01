import { createMemoryBlobStore } from '../../../test/memoryBlobStore';
import { memoryDb } from '../../../test/memoryDb';
import { fields, frontImage, image, images, importEntry, makeStore } from '../../../test/fixtures';
import { createAead, generateKey } from '../../crypto/aead';
import { base64, utf8 } from '../../crypto/bytes';
import { createCardStore, CardNotFoundError, FolderNotFoundError } from '../cardStore';
import { fieldsOf } from '../batch';
import { migrate } from '../../storage/sqlDb';
import { BlobStore } from '../../storage/blobStore';

async function makeStoreWithBlobPut(
  failPut: (name: string, priorPutNames: readonly string[]) => boolean,
): Promise<{ store: ReturnType<typeof createCardStore>; blobs: ReturnType<typeof createMemoryBlobStore> }> {
  const db = memoryDb();
  await migrate(db);
  const inner = createMemoryBlobStore();
  const priorPutNames: string[] = [];
  const blobs: BlobStore & { raw: Map<string, Uint8Array> } = {
    raw: inner.raw,
    async put(name, bytes) {
      if (failPut(name, priorPutNames)) throw new Error('put failed');
      priorPutNames.push(name);
      return inner.put(name, bytes);
    },
    get: (name) => inner.get(name),
    remove: (name) => inner.remove(name),
    list: () => inner.list(),
  };
  let clock = 1_000_000;
  let nextId = 0;
  const store = createCardStore({
    db,
    blobs,
    aead: createAead(generateKey()),
    now: () => (clock += 1_000),
    newId: () => `card${++nextId}`,
  });
  return { store, blobs: inner };
}

const text = (b64: string | null) => (b64 === null ? null : utf8.decode(base64.decode(b64)));
const INSERT =
  'INSERT INTO cards (id, pinned, position, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)';

test('moving a document changes its Space and preserves any preceding edit', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields({ name: 'Passport', spaceId: 'family' }), images('passport'));
  await Promise.all([
    store.update(card.id, { ...fieldsOf(card), tags: ['ID'] }),
    store.setSpace(card.id, 'travel'),
  ]);
  expect(await store.get(card.id)).toMatchObject({ name: 'Passport', tags: ['ID'], spaceId: 'travel' });
  expect(text(await store.loadImage(card.id, 'front'))).toBe('JPEG:passport');
});

test('create stores fields and tags without pinning new documents', async () => {
  const { store } = await makeStore();
  const a = await store.create(fields({ name: 'Emirates ID', tags: ['ID', 'Government'] }), images('a'));
  const b = await store.create(fields({ name: 'Gym' }), images('b', true));
  expect(a).toMatchObject({ id: 'card1', name: 'Emirates ID', tags: ['ID', 'Government'], pinned: false, position: 0, hasBack: false, backAspect: null });
  expect(b).toMatchObject({ id: 'card2', tags: [], pinned: false, position: 0, hasBack: true, backAspect: 1.586 });
  expect(await store.get('card1')).toEqual(a);
  expect(await store.count()).toBe(2);
  expect((await store.ids()).sort()).toEqual(['card1', 'card2']);
});

test('folder migration preserves tags, pin state, and a full eight-tag document', async () => {
  const { store } = await makeStore();
  const folder = await store.createFolder('Family documents');
  const tags = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const card = await store.create(fields({ name: 'Passport', tags, folderId: folder.id }), images('passport'));
  await store.setPinned(card.id, true);
  await store.migrateFoldersToTags();
  expect(await store.get(card.id)).toMatchObject({ pinned: true, position: 0, folderId: null, tags: [...tags, 'Family documents'] });
  expect(await store.listFolders()).toEqual([]);
  await store.migrateFoldersToTags();
  expect((await store.get(card.id))?.tags).toEqual([...tags, 'Family documents']);
});

test('folder migration includes recently deleted documents and deduplicates existing tags', async () => {
  const { store } = await makeStore();
  const folder = await store.createFolder('Family');
  const card = await store.create(fields({ name: 'Archive', tags: ['family'], folderId: folder.id }), images('archive'));
  await store.moveToRecentlyDeleted(card.id);
  await store.migrateFoldersToTags();
  expect(await store.listRecentlyDeleted()).toEqual([
    expect.objectContaining({ id: card.id, folderId: null, tags: ['family'] }),
  ]);
  expect(await store.listFolders()).toEqual([]);
});

test('images round-trip per side', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields(), images('x', true));
  expect(text(await store.loadImage(card.id, 'front'))).toBe('JPEG:x');
  expect(text(await store.loadImage(card.id, 'thumb'))).toBe('THUMB:x');
  expect(text(await store.loadImage(card.id, 'back'))).toBe('JPEG:x-back');
});

test('a card without a back has no back image', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields(), images('x'));
  expect(await store.loadImage(card.id, 'back')).toBeNull();
});

test('nothing readable is stored in plaintext', async () => {
  const { store, db, blobs } = await makeStore();
  await store.create(fields({ name: 'Emirates ID', expiresOn: '2031-12-31' }), images('secret', true));
  const row = await db.getFirstAsync<{ payload: Uint8Array }>('SELECT payload FROM cards', []);
  const payloadText = utf8.decode(row!.payload);
  expect(payloadText).not.toContain('Emirates');
  expect(payloadText).not.toContain('2031');
  expect(blobs.raw.size).toBe(3);
  for (const bytes of blobs.raw.values()) expect(utf8.decode(bytes)).not.toContain('secret');
});

test('update changes fields and images and bumps updatedAt', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields(), images('old', true));
  const updated = await store.update(card.id, fields({ name: 'Gold Gym', expiresOn: '2027-05-01' }), {
    front: frontImage('new', 0.7),
  });
  expect(updated).toMatchObject({ name: 'Gold Gym', expiresOn: '2027-05-01', frontAspect: 0.7, hasBack: true });
  expect(updated.updatedAt).toBeGreaterThan(card.updatedAt);
  expect(text(await store.loadImage(card.id, 'front'))).toBe('JPEG:new');
  expect(text(await store.loadImage(card.id, 'thumb'))).toBe('THUMB:new');
  expect(text(await store.loadImage(card.id, 'back'))).toBe('JPEG:old-back');
  expect(await store.get(card.id)).toEqual(updated);
});

test('update with back: null removes the back image', async () => {
  const { store, blobs } = await makeStore();
  const card = await store.create(fields(), images('x', true));
  const updated = await store.update(card.id, fields(), { back: null });
  expect(updated).toMatchObject({ hasBack: false, backAspect: null });
  expect(blobs.raw.has(`${card.id}.back`)).toBe(false);
});

test('update can add a back image', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields(), images('x'));
  const updated = await store.update(card.id, fields(), { back: image('added', 1.5) });
  expect(updated).toMatchObject({ hasBack: true, backAspect: 1.5 });
  expect(text(await store.loadImage(card.id, 'back'))).toBe('JPEG:added');
});

test('update of a missing card throws CardNotFoundError', async () => {
  const { store } = await makeStore();
  await expect(store.update('nope', fields())).rejects.toBeInstanceOf(CardNotFoundError);
});

test('erasing a deleted document removes the row and every image', async () => {
  const { store, blobs } = await makeStore();
  const card = await store.create(fields(), images('x', true));
  await store.moveToRecentlyDeleted(card.id);
  await store.erase(card.id);
  expect(await store.get(card.id)).toBeNull();
  expect(await store.ids()).toEqual([]);
  expect(blobs.raw.size).toBe(0);
});

test('new cards sort alphabetically after pinned cards; pinning appends to the end', async () => {
  const { store } = await makeStore();
  const a = await store.create(fields({ name: 'B card' }), images('a'));
  const b = await store.create(fields({ name: 'A card' }), images('b'));
  const c = await store.create(fields({ name: 'C card' }), images('c'));
  expect((await store.list()).map((x) => x.id)).toEqual([b.id, a.id, c.id]);
  await store.setPinned(c.id, true);
  expect((await store.list()).map((x) => x.id)).toEqual([c.id, b.id, a.id]);
  await store.setPinned(a.id, true);
  expect((await store.list()).map((x) => x.id)).toEqual([c.id, a.id, b.id]);
  expect((await store.get(c.id))?.position).toBe(0);
  expect((await store.get(a.id))?.position).toBe(1);
});

test('setPinned to the current state does not move the card', async () => {
  const { store } = await makeStore();
  const a = await store.create(fields(), images('a'));
  const b = await store.create(fields(), images('b'));
  await store.setPinned(a.id, true);
  await store.setPinned(b.id, true);
  await store.setPinned(a.id, true);
  expect((await store.get(a.id))!.position).toBe(0);
});

test('reorderPinned sets the pinned order', async () => {
  const { store } = await makeStore();
  const a = await store.create(fields(), images('a'));
  const b = await store.create(fields(), images('b'));
  const c = await store.create(fields(), images('c'));
  for (const card of [a, b, c]) await store.setPinned(card.id, true);
  await store.reorderPinned([c.id, a.id, b.id]);
  expect((await store.list()).map((x) => x.id)).toEqual([c.id, a.id, b.id]);
});

test('the pinned order survives a restart and moving a document to another Space', async () => {
  const { db, blobs, aead, store } = await makeStore();
  const a = await store.create(fields(), images('a'));
  const b = await store.create(fields(), images('b'));
  const c = await store.create(fields(), images('c'));
  for (const card of [a, b, c]) await store.setPinned(card.id, true);
  await store.reorderPinned([c.id, a.id, b.id]);
  await store.setSpace(a.id, 'travel');
  const reopened = createCardStore({ db, blobs, aead, now: () => 9_000_000, newId: () => 'unused' });
  const pinned = (await reopened.list()).filter((card) => card.pinned);
  expect(pinned.map((card) => card.id)).toEqual([c.id, a.id, b.id]);
  expect(pinned[1].spaceId).toBe('travel');
});

test('lastChangeAt follows the latest create or update', async () => {
  const { store } = await makeStore();
  expect(await store.lastChangeAt()).toBeNull();
  const card = await store.create(fields(), images('a'));
  expect(await store.lastChangeAt()).toBe(card.updatedAt);
  const updated = await store.update(card.id, fields({ name: 'New' }));
  expect(await store.lastChangeAt()).toBe(updated.updatedAt);
});

test('list skips rows that cannot be decrypted', async () => {
  const { store, db } = await makeStore();
  const good = await store.create(fields(), images('x'));
  await db.runAsync(INSERT, ['broken', 1, 5, new Uint8Array([1, 2, 3]), 1, 1]);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  expect((await store.list()).map((c) => c.id)).toEqual([good.id]);
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();
});

describe('insertMany', () => {
  test('merge appends imported pinned cards after existing ones, in their own order', async () => {
    const { store } = await makeStore();
    const a = await store.create(fields({ name: 'Mine A' }), images('a'));
    const b = await store.create(fields({ name: 'Mine B' }), images('b'));
    await store.setPinned(a.id, true);
    await store.setPinned(b.id, true);
    await store.insertMany(
      [
        importEntry('imp1', { name: 'Imported 1', pinned: true, position: 5 }),
        importEntry('imp2', { name: 'Imported 2', pinned: true, position: 2 }, true),
        importEntry('imp3', { name: 'Imported 3', pinned: false, position: 0 }),
      ],
      { replace: false },
    );
    expect((await store.list()).map((c) => c.id)).toEqual([a.id, b.id, 'imp2', 'imp1', 'imp3']);
    expect(text(await store.loadImage('imp2', 'back'))).toBe('JPEG:imp2-back');
    expect((await store.get('imp1'))!.createdAt).toBe(1_000);
  });

  test('replace removes previous cards and their images', async () => {
    const { store, blobs } = await makeStore();
    const old = await store.create(fields(), images('old', true));
    await store.insertMany([importEntry('imp1')], { replace: true });
    expect(await store.ids()).toEqual(['imp1']);
    expect([...blobs.raw.keys()].filter((k) => k.startsWith(old.id))).toEqual([]);
    expect((await store.get('imp1'))!.position).toBe(0);
  });

  test('a failed replace leaves existing cards untouched', async () => {
    const { store, blobs } = await makeStore();
    const keep = await store.create(fields({ name: 'Keep me' }), images('keep', true));
    const keepBlobKeys = [...blobs.raw.keys()].sort();
    // Duplicate ids make the second INSERT fail inside the transaction.
    await expect(
      store.insertMany([importEntry('dup'), importEntry('dup')], { replace: true }),
    ).rejects.toThrow();
    expect((await store.list()).map((c) => c.name)).toEqual(['Keep me']);
    expect(text(await store.loadImage(keep.id, 'front'))).toBe('JPEG:keep');
    expect(text(await store.loadImage(keep.id, 'back'))).toBe('JPEG:keep-back');
    expect([...blobs.raw.keys()].sort()).toEqual(keepBlobKeys);
  });

  test('a failed replace does not overwrite an existing id\'s images before commit', async () => {
    const { store, blobs } = await makeStore();
    const keep = await store.create(fields({ name: 'Keep me' }), images('keep', true));
    const keepBlobKeys = [...blobs.raw.keys()].sort();
    await expect(
      store.insertMany(
        [importEntry(keep.id, { name: 'Imported overwrite' }, true), importEntry('dup'), importEntry('dup')],
        { replace: true },
      ),
    ).rejects.toThrow();
    expect((await store.list()).map((c) => c.name)).toEqual(['Keep me']);
    expect(text(await store.loadImage(keep.id, 'front'))).toBe('JPEG:keep');
    expect(text(await store.loadImage(keep.id, 'back'))).toBe('JPEG:keep-back');
    expect([...blobs.raw.keys()].sort()).toEqual(keepBlobKeys);
  });

  test('cleans up partial blobs when a new id\'s image write fails before commit', async () => {
    const { store, blobs } = await makeStoreWithBlobPut((name) => name === 'dup.thumb');
    const keep = await store.create(fields({ name: 'Keep me' }), images('keep', true));
    const keepBlobKeys = [...blobs.raw.keys()].sort();
    await expect(store.insertMany([importEntry('dup')], { replace: false })).rejects.toThrow('put failed');
    expect((await store.list()).map((c) => c.name)).toEqual(['Keep me']);
    expect([...blobs.raw.keys()].sort()).toEqual(keepBlobKeys);
  });

  test('a failed selective restore retains the original files and rows', async () => {
    const { store, blobs } = await makeStoreWithBlobPut((name) => name === 'new.thumb');
    const original = await store.create(fields({ name: 'Keep me' }), images('keep', true));
    const keys = [...blobs.raw.keys()].sort();
    await expect(store.insertMany([importEntry(original.id), importEntry('new')], {
      replace: false,
      replaceCards: new Set([original.id]),
    })).rejects.toThrow('put failed');
    expect(await store.list()).toEqual([original]);
    expect(text(await store.loadImage(original.id, 'front'))).toBe('JPEG:keep');
    expect(text(await store.loadImage(original.id, 'back'))).toBe('JPEG:keep-back');
    expect([...blobs.raw.keys()].sort()).toEqual(keys);
  });

  test('does not delete committed new blobs when a post-commit existing-id write fails', async () => {
    const { store, blobs } = await makeStoreWithBlobPut(
      (name, prior) => name.endsWith('.front') && prior.some((p) => p.startsWith('imp1.')),
    );
    const keep = await store.create(fields({ name: 'Keep me' }), images('keep', true));
    await expect(
      store.insertMany([importEntry('imp1'), importEntry(keep.id, { name: 'Imported' })], { replace: true }),
    ).rejects.toThrow('put failed');
    expect(await store.get('imp1')).not.toBeNull();
    expect(text(await store.loadImage('imp1', 'front'))).toBe('JPEG:imp1');
    expect(text(await store.loadImage(keep.id, 'front'))).toBe('JPEG:keep');
    expect(blobs.raw.has('imp1.front')).toBe(true);
  });
});

test('cards saved before number and notes were removed still load, without them', async () => {
  const db = memoryDb();
  await migrate(db);
  const aead = createAead(generateKey());
  const store = createCardStore({ db, blobs: createMemoryBlobStore(), aead });
  const legacy = {
    name: 'Coffee club',
    category: 'loyalty',
    number: '1234',
    notes: 'Gold tier',
    expiresOn: null,
    hasBack: false,
    frontAspect: 1.586,
    backAspect: null,
  };
  await db.runAsync(
    'INSERT INTO cards (id, pinned, position, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ['old1', 0, 0, aead.seal(utf8.encode(JSON.stringify(legacy))), 1, 1],
  );
  const [card] = await store.list();
  expect(card).toEqual({
    id: 'old1',
    blurPreview: false,
    name: 'Coffee club',
    expiresOn: null,
    remindDaysBefore: 14,
    tags: [], // saved before tags existed, under the retired Loyalty category
    documentKey: null,
    folderId: null,
    personId: null,
    pinned: false,
    position: 0,
    hasBack: false,
    frontAspect: 1.586,
    backAspect: null,
    pdf: null, // saved before PDF cards existed
    readText: null, // saved before card text was kept: read once, later
    vertical: false, // saved before the setting: from the picture, which is landscape
    createdAt: 1,
    updatedAt: 1,
  });
});

test('a person is distinct from folders and tags, and removing one keeps documents', async () => {
  const { store, db } = await makeStore();
  const person = await store.createPerson('Sara');
  const card = await store.create(fields({ personId: person.id, tags: ['ID'] }), images('sara'));
  expect(await store.listPeople()).toEqual([person]);
  expect(await store.get(card.id)).toMatchObject({ personId: person.id, tags: ['ID'] });
  const row = await db.getFirstAsync<{ payload: Uint8Array }>('SELECT payload FROM people WHERE id = ?', [person.id]);
  expect(Buffer.from(row!.payload).toString()).not.toContain('Sara');
  await store.removePerson(person.id);
  expect(await store.get(card.id)).toMatchObject({ personId: null, tags: ['ID'] });
  expect(await store.listPeople()).toEqual([]);
});

describe('folders', () => {
  test('are created, renamed and listed by name, with their names sealed', async () => {
    const { store, db } = await makeStore();
    const work = await store.createFolder('  Work ');
    await store.createFolder('family');
    expect(work.name).toBe('Work');
    expect((await store.listFolders()).map((f) => f.name)).toEqual(['family', 'Work']);
    await store.renameFolder(work.id, 'Office');
    expect((await store.listFolders()).map((f) => f.name)).toEqual(['family', 'Office']);
    const rows = await db.getAllAsync<{ payload: Uint8Array }>('SELECT payload FROM folders', []);
    for (const row of rows) expect(Buffer.from(row.payload).toString('latin1')).not.toMatch(/family|Office/);
  });

  test('renaming a folder that is gone fails', async () => {
    const { store } = await makeStore();
    await expect(store.renameFolder('nope', 'x')).rejects.toThrow(FolderNotFoundError);
  });

  test("a card's folder is saved on create and update", async () => {
    const { store } = await makeStore();
    const folder = await store.createFolder('Health');
    const card = await store.create(fields({ folderId: folder.id }), images('a'));
    expect((await store.get(card.id))!.folderId).toBe(folder.id);
    await store.update(card.id, fields({ folderId: null }));
    expect((await store.get(card.id))!.folderId).toBeNull();
  });

  test('deleting a folder keeps its cards, outside any folder', async () => {
    const { store } = await makeStore();
    const folder = await store.createFolder('Health');
    const card = await store.create(fields({ folderId: folder.id }), images('a'));
    await store.removeFolder(folder.id);
    expect(await store.listFolders()).toEqual([]);
    expect((await store.get(card.id))!.folderId).toBeNull();
  });

  test('insertMany writes folders: replace swaps them, merge keeps names already on the phone', async () => {
    const { store } = await makeStore();
    const mine = await store.createFolder('Mine');
    const incoming = [
      { id: mine.id, name: 'Theirs', createdAt: 1 },
      { id: 'f-new', name: 'New', createdAt: 2 },
    ];
    await store.insertMany([importEntry('x1', { folderId: 'f-new' })], { replace: false, folders: incoming });
    expect((await store.listFolders()).map((f) => f.name)).toEqual(['Mine', 'New']);
    expect((await store.get('x1'))!.folderId).toBe('f-new');

    await store.insertMany([], { replace: true, folders: [{ id: 'f-only', name: 'Only', createdAt: 3 }] });
    expect((await store.listFolders()).map((f) => f.id)).toEqual(['f-only']);
  });
});

describe('PDF cards', () => {
  const pdf = (coverPage = 0) => ({ pdfBase64: base64.encode(utf8.encode('%PDF-1.7 secret')), pageCount: 3, coverPage });

  test('keep the whole PDF, sealed, next to the cover page picture', async () => {
    const { store, blobs } = await makeStore();
    const card = await store.create(fields(), { ...images('cover'), pdf: pdf(1) });
    expect(card.pdf).toEqual({ pageCount: 3, coverPage: 1 });
    expect(await store.get(card.id)).toEqual(card);
    expect(text(await store.loadPdf(card.id))).toBe('%PDF-1.7 secret');
    const stored = [...blobs.raw.values()].map((b) => Buffer.from(b).toString('latin1'));
    expect(stored.some((b) => b.includes('%PDF'))).toBe(false);
  });

  test('a photo card has no PDF', async () => {
    const { store } = await makeStore();
    const card = await store.create(fields(), images('a'));
    expect(card.pdf).toBeNull();
    expect(await store.loadPdf(card.id)).toBeNull();
  });

  test('update can change the cover page, and pdf: null turns it back into a photo card', async () => {
    const { store } = await makeStore();
    const card = await store.create(fields(), { ...images('cover'), pdf: pdf(0) });
    const moved = await store.update(card.id, fields(), { front: frontImage('page2'), pdf: pdf(2) });
    expect(moved.pdf).toEqual({ pageCount: 3, coverPage: 2 });
    const photo = await store.update(card.id, fields(), { front: frontImage('photo'), pdf: null });
    expect(photo.pdf).toBeNull();
    expect(await store.loadPdf(card.id)).toBeNull();
    expect(text(await store.loadImage(card.id, 'front'))).toBe('JPEG:photo');
  });

  test('erasing deletes the PDF too', async () => {
    const { store, blobs } = await makeStore();
    const card = await store.create(fields(), { ...images('cover'), pdf: pdf() });
    await store.moveToRecentlyDeleted(card.id);
    await store.erase(card.id);
    expect(await blobs.list()).toEqual([]);
  });

  test('a restored PDF document keeps its PDF', async () => {
    const { store } = await makeStore();
    const card = await store.create(fields(), { ...images('cover'), pdf: pdf(2) });
    await store.moveToRecentlyDeleted(card.id);
    await store.restore(card.id);
    expect((await store.get(card.id))!.pdf).toEqual({ pageCount: 3, coverPage: 2 });
    expect(text(await store.loadPdf(card.id))).toBe('%PDF-1.7 secret');
  });
});

test('a card saved with a category has it as its first tag, and loses the category when next saved', async () => {
  const db = memoryDb();
  await migrate(db);
  const aead = createAead(generateKey());
  const store = createCardStore({ db, blobs: createMemoryBlobStore(), aead });
  const payload = (category: string, tags?: string[]) => ({ name: 'Old', category, tags, expiresOn: null, hasBack: false, frontAspect: 1.586, backAspect: null });
  const saved: [string, ReturnType<typeof payload>][] = [
    ['builtin', payload('insurance', ['Family'])],
    ['typed', payload('Vehicle')],
    ['other', payload('other', ['Family'])],
    ['same', payload('id', ['family', 'ID'])],
  ];
  for (const [id, legacy] of saved) {
    await db.runAsync(
      'INSERT INTO cards (id, pinned, position, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, 0, 0, aead.seal(utf8.encode(JSON.stringify(legacy))), 1, 1],
    );
  }
  expect((await store.get('builtin'))?.tags).toEqual(['Insurance', 'Family']);
  expect((await store.get('typed'))?.tags).toEqual(['Vehicle']);
  expect((await store.get('other'))?.tags).toEqual(['Family']);
  expect((await store.get('same'))?.tags).toEqual(['ID', 'family']);
  expect(await store.get('builtin')).not.toHaveProperty('category');

  // Taking the tag off sticks: the old category is gone from what is saved, so it isn't read back.
  const card = (await store.get('builtin'))!;
  await store.update('builtin', { ...fieldsOf(card), tags: ['Family'] });
  expect((await store.get('builtin'))?.tags).toEqual(['Family']);
  const row = await db.getFirstAsync<{ payload: Uint8Array }>("SELECT payload FROM cards WHERE id = 'builtin'", []);
  expect(JSON.parse(utf8.decode(aead.open(row!.payload)))).not.toHaveProperty('category');
});

test('the text read off a card is sealed with it and comes back', async () => {
  const { store } = await makeStore();
  const readText = { front: 'DAMAN HEALTH INSURANCE', back: 'Policy 2025-ENH-00412' };
  const card = await store.create(fields({ readText }), images('a'));
  expect((await store.get(card.id))?.readText).toEqual(readText);
  await store.update(card.id, fields({ readText: { front: 'NEW', back: '' } }));
  expect((await store.get(card.id))?.readText).toEqual({ front: 'NEW', back: '' });
});

test('a number-only payment record round-trips without extra fields or OCR', async () => {
  const { store, db, aead } = await makeStore();
  const paymentCard = { number: '4111111111111111' };
  const card = await store.create(fields({ paymentCard, readText: { front: 'CVV 123', back: '' } }), images('payment'));
  expect((await store.get(card.id))?.paymentCard).toEqual(paymentCard);
  const row = await db.getFirstAsync<{ payload: Uint8Array }>('SELECT payload FROM cards WHERE id = ?', [card.id]);
  const sealed = JSON.parse(utf8.decode(aead.open(row!.payload)));
  expect(sealed.paymentCard).toEqual(paymentCard);
  expect(sealed.readText).toBeNull();
});

test('payment fields are sealed, and a payment OCR transcript is not persisted', async () => {
  const { store, db, aead } = await makeStore();
  const paymentCard = { number: '4111111111111111', network: 'Visa', bank: 'HSBC', currency: 'EUR', cardholder: 'JANE SMITH' };
  const imported = { ...paymentCard, cvv: '123' };
  const card = await store.create(fields({ name: 'HSBC · Visa · EUR · 1111', paymentCard: imported,
    readText: { front: '4111111111111111 CVV 123', back: '' } }), images('payment'));
  expect((await store.get(card.id)?.then((value) => value?.paymentCard))).toEqual(paymentCard);
  expect((await store.get(card.id))?.readText).toBeNull();
  const row = await db.getFirstAsync<{ payload: Uint8Array }>('SELECT payload FROM cards WHERE id = ?', [card.id]);
  expect(Buffer.from(row!.payload).toString('latin1')).not.toContain(paymentCard.number);
  expect(Buffer.from(row!.payload).toString('latin1')).not.toContain('CVV 123');
  const sealed = JSON.parse(utf8.decode(aead.open(row!.payload)));
  expect(sealed.paymentCard).toEqual(paymentCard);
  expect(sealed.readText).toBeNull();
});

test('all PDF page text is sealed with the document', async () => {
  const { store } = await makeStore();
  const pages = ['Cover', 'Terms', 'Renewal code Z8Q4'];
  const card = await store.create(fields({ readText: { front: 'Cover', back: 'Terms', pages } }),
    { ...images('pdf'), pdf: { pdfBase64: base64.encode(utf8.encode('%PDF-1.7 test')), pageCount: 3, coverPage: 0 } });
  expect((await store.get(card.id))?.readText?.pages).toEqual(pages);
});

test('a card keeps its shape, and one saved before the setting takes it from its picture', async () => {
  const { store } = await makeStore();
  const upright = await store.create(fields({ vertical: true }), images('a'));
  expect((await store.get(upright.id))?.vertical).toBe(true);
  await store.update(upright.id, fields({ vertical: false }));
  expect((await store.get(upright.id))?.vertical).toBe(false);

  const db = memoryDb();
  await migrate(db);
  const aead = createAead(generateKey());
  const old = createCardStore({ db, blobs: createMemoryBlobStore(), aead });
  const legacy = (frontAspect: number) => ({ name: 'Old', category: 'other', expiresOn: null, hasBack: false, frontAspect, backAspect: null });
  for (const [id, aspect] of [['tall', 0.63], ['wide', 1.586]] as const) {
    await db.runAsync(
      'INSERT INTO cards (id, pinned, position, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, 0, 0, aead.seal(utf8.encode(JSON.stringify(legacy(aspect)))), 1, 1],
    );
  }
  expect((await old.get('tall'))?.vertical).toBe(true);
  expect((await old.get('wide'))?.vertical).toBe(false);
});


test('blur preference persists and survives edits of other fields', async () => {
  const { store } = await makeStore();
  const card = await store.create(fields({ blurPreview: true }), images('private'));
  expect((await store.get(card.id))?.blurPreview).toBe(true);
  await store.update(card.id, { ...fieldsOf(card), name: 'Renamed' });
  expect((await store.get(card.id))?.blurPreview).toBe(true);
  await store.update(card.id, { ...fieldsOf(card), blurPreview: false });
  expect((await store.get(card.id))?.blurPreview).toBe(false);
});

describe('Recently deleted', () => {
  const DAY = 24 * 60 * 60 * 1000;

  test('a deleted document leaves the list and the count, and waits in Recently deleted', async () => {
    const { store } = await makeStore();
    const kept = await store.create(fields({ name: 'Kept' }), images('k'));
    const gone = await store.create(fields({ name: 'Gone' }), images('g'));
    await store.moveToRecentlyDeleted(gone.id);
    expect((await store.list()).map((c) => c.id)).toEqual([kept.id]);
    expect(await store.count()).toBe(1);
    expect(await store.get(gone.id)).toBeNull();
    const deleted = await store.listRecentlyDeleted();
    expect(deleted.map((c) => c.name)).toEqual(['Gone']);
    expect(deleted[0].deletedAt).toEqual(expect.any(Number));
    expect(await store.loadImage(gone.id, 'thumb')).not.toBeNull();
  });

  test('restore brings a document back exactly as it was, photos and all', async () => {
    const { store } = await makeStore();
    const folder = await store.createFolder('Health');
    const card = await store.create(
      fields({
        name: 'Daman',
        tags: ['Insurance'],
        folderId: folder.id,
        expiresOn: '2027-01-01',
        remindDaysBefore: 30,
        readText: { front: 'DAMAN', back: 'POLICY' },
      }),
      images('daman', true),
    );
    await store.setPinned(card.id, true);
    const before = await store.get(card.id);
    expect(before?.pinned).toBe(true);
    await store.moveToRecentlyDeleted(card.id);
    await store.restore(card.id);
    expect(await store.get(card.id)).toEqual(before);
    expect(await store.listRecentlyDeleted()).toEqual([]);
    expect(text(await store.loadImage(card.id, 'back'))).toBe('JPEG:daman-back');
  });

  test('a tag can be taken off documents in Recently deleted, so restoring does not bring it back (#97)', async () => {
    const { store } = await makeStore();
    const card = await store.create(fields({ name: 'Daman', tags: ['Insurance', 'Health'] }), images('daman'));
    const other = await store.create(fields({ name: 'Gym', tags: ['Sport'] }), images('gym'));
    await store.moveToRecentlyDeleted(card.id);
    await store.moveToRecentlyDeleted(other.id);
    expect(await store.removeTagFromRecentlyDeleted('insurance')).toBe(1);
    expect((await store.listRecentlyDeleted()).find((c) => c.id === card.id)?.tags).toEqual(['Health']);
    await store.restore(card.id);
    expect(await store.get(card.id)).toMatchObject({ name: 'Daman', tags: ['Health'] });
    expect(text(await store.loadImage(card.id, 'front'))).toBe('JPEG:daman');
    expect((await store.listRecentlyDeleted())[0].tags).toEqual(['Sport']);
  });

  test('the most recently deleted comes first', async () => {
    const { store } = await makeStore();
    const a = await store.create(fields({ name: 'A' }), images('a'));
    const b = await store.create(fields({ name: 'B' }), images('b'));
    await store.moveToRecentlyDeleted(a.id);
    await store.moveToRecentlyDeleted(b.id);
    expect((await store.listRecentlyDeleted()).map((c) => c.name)).toEqual(['B', 'A']);
  });

  test('purge erases, photos included, only what was deleted 30 days ago or more', async () => {
    const { store, blobs, advance } = await makeStore();
    const old = await store.create(fields({ name: 'Old' }), images('old', true));
    const recent = await store.create(fields({ name: 'Recent' }), images('recent'));
    const current = await store.create(fields({ name: 'Current' }), images('current'));
    await store.moveToRecentlyDeleted(old.id);
    advance(2 * DAY);
    await store.moveToRecentlyDeleted(recent.id);
    advance(28 * DAY);
    expect(await store.purgeRecentlyDeleted()).toBe(1);
    expect((await store.listRecentlyDeleted()).map((c) => c.name)).toEqual(['Recent']);
    expect((await store.list()).map((c) => c.id)).toEqual([current.id]);
    expect((await blobs.list()).filter((n) => n.startsWith(`${old.id}.`))).toEqual([]);
    expect(await store.loadImage(recent.id, 'front')).not.toBeNull();
    expect(await store.ids()).not.toContain(old.id);
  });

  test('erase removes one deleted document and its photos for good', async () => {
    const { store, blobs } = await makeStore();
    const a = await store.create(fields({ name: 'A' }), images('a', true));
    const b = await store.create(fields({ name: 'B' }), images('b'));
    await store.moveToRecentlyDeleted(a.id);
    await store.moveToRecentlyDeleted(b.id);
    await store.erase(a.id);
    expect((await store.listRecentlyDeleted()).map((c) => c.name)).toEqual(['B']);
    expect((await blobs.list()).filter((n) => n.startsWith(`${a.id}.`))).toEqual([]);
  });

  test('erase leaves a current document alone', async () => {
    const { store } = await makeStore();
    const a = await store.create(fields({ name: 'A' }), images('a'));
    await store.erase(a.id);
    expect(await store.get(a.id)).not.toBeNull();
  });

  test('emptying Recently deleted erases every deleted document and nothing else', async () => {
    const { store, blobs } = await makeStore();
    const a = await store.create(fields({ name: 'A' }), images('a'));
    const b = await store.create(fields({ name: 'B' }), images('b'));
    const c = await store.create(fields({ name: 'C' }), images('c'));
    await store.moveToRecentlyDeleted(a.id);
    await store.moveToRecentlyDeleted(b.id);
    await store.eraseRecentlyDeleted();
    expect(await store.listRecentlyDeleted()).toEqual([]);
    expect((await store.list()).map((x) => x.id)).toEqual([c.id]);
    expect((await blobs.list()).every((n) => n.startsWith(`${c.id}.`))).toBe(true);
  });

  test('a document saved before Recently deleted existed is still current after the upgrade', async () => {
    const db = memoryDb();
    // The schema as it was before the deletion timestamp, holding one document.
    await db.execAsync(`
      CREATE TABLE cards (id TEXT PRIMARY KEY NOT NULL, pinned INTEGER NOT NULL, position INTEGER NOT NULL,
        payload BLOB NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, folder_id TEXT);
      CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE TABLE folders (id TEXT PRIMARY KEY NOT NULL, payload BLOB NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE notes (id TEXT PRIMARY KEY NOT NULL, pinned INTEGER NOT NULL, payload BLOB NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      PRAGMA user_version = 5;`);
    const aead = createAead(generateKey());
    const payload = { name: 'Old', expiresOn: null, tags: [], hasBack: false, frontAspect: 1.586, backAspect: null };
    await db.runAsync(INSERT, ['old', 0, 0, aead.seal(utf8.encode(JSON.stringify(payload))), 1, 1]);
    await migrate(db);
    const store = createCardStore({ db, blobs: createMemoryBlobStore(), aead });
    expect((await store.list()).map((c) => c.name)).toEqual(['Old']);
    expect(await store.listRecentlyDeleted()).toEqual([]);
  });
});

test('new documents reopen in Others unless a Space was explicitly assigned', async () => {
  const { store, db, blobs, aead } = await makeStore();
  const unassigned = await store.create(fields(), images('one'));
  const personal = await store.create(fields({ spaceId: 'personal' }), images('two'));
  const reopened = createCardStore({ db, blobs, aead });
  expect(await reopened.get(unassigned.id)).toMatchObject({ spaceId: 'others' });
  expect(await reopened.get(personal.id)).toMatchObject({ spaceId: 'personal' });
});
