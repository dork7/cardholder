import { Aead } from '../crypto/aead';
import { base64, utf8 } from '../crypto/bytes';
import { TAG_MAX_LENGTH } from '../config';
import { queueLibraryWrite } from '../storage/libraryWrites';
import { SqlDb } from '../storage/sqlDb';
import { listRecentTags, recordRecentTags } from './recentTags';
import { normalizeTags, sameTag } from './tags';

const REGISTRY = 'savedTags';

export function createTagStore(db: SqlDb, aead: Aead, now: () => number) {
  const list = async (): Promise<string[]> => {
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [REGISTRY]);
    return row ? normalizeTags(JSON.parse(utf8.decode(aead.open(base64.decode(row.value))))) : [];
  };
  const replace = (rawTags: readonly string[]) => queueLibraryWrite(db, async () => {
    const tags = normalizeTags(rawTags);
    if (tags.some((tag) => [...tag].length > TAG_MAX_LENGTH)) throw new Error('Invalid tag');
    await db.withTransactionAsync(async () => {
      const sealed = base64.encode(aead.seal(utf8.encode(JSON.stringify(tags))));
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [REGISTRY, sealed]);
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['documentsChangedAt', String(now())]);
    });
    return tags;
  });
  const add = (name: string) => queueLibraryWrite(db, async () => {
    const [tag] = normalizeTags([name]);
    if (!tag || [...tag].length > TAG_MAX_LENGTH) throw new Error('Invalid tag');
    const current = await list();
    const existing = current.find((value) => sameTag(value, tag));
    if (existing) return existing;
    await db.withTransactionAsync(async () => {
      const sealed = base64.encode(aead.seal(utf8.encode(JSON.stringify([...current, tag]))));
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [REGISTRY, sealed]);
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['documentsChangedAt', String(now())]);
    });
    return tag;
  });
  const remove = (tag: string) => queueLibraryWrite(db, async () => {
    const current = await list();
    const next = current.filter((value) => !sameTag(value, tag));
    if (next.length === current.length) return;
    await db.withTransactionAsync(async () => {
      const sealed = base64.encode(aead.seal(utf8.encode(JSON.stringify(next))));
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [REGISTRY, sealed]);
      await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['documentsChangedAt', String(now())]);
    });
  });
  // Saving a document records the tags added to it; filtering by a tag is recorded with markUsed.
  const recent = () => listRecentTags(db, aead);
  const markUsed = (tag: string) => queueLibraryWrite(db, () => recordRecentTags(db, aead, [tag]));
  return { list, add, remove, replace, recent, markUsed };
}

export type TagStore = ReturnType<typeof createTagStore>;
