import { Aead } from '../crypto/aead';
import { base64, utf8 } from '../crypto/bytes';
import { SqlDb } from '../storage/sqlDb';
import { allTags, normalizeTags, sameTag } from './tags';
import { Card } from './types';

const KEY = 'recentTags';
// More than Home shows, so when a shown tag goes an older one can take its place.
const KEPT = 30;

// The tags last added to a document or filtered by, newest first. Like Recently visited, this stays
// on the device: it is not in backups. Names are the user's own words, so they are sealed.
export async function listRecentTags(db: SqlDb, aead: Aead): Promise<string[]> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [KEY]);
  if (!row) return [];
  try {
    return normalizeTags(JSON.parse(utf8.decode(aead.open(base64.decode(row.value)))));
  } catch {
    console.warn('Recent tags are unreadable; starting again');
    return [];
  }
}

// `tags` in the order they were used, so the last one ends up first. Runs inside a library write.
export async function recordRecentTags(db: SqlDb, aead: Aead, tags: readonly string[]): Promise<void> {
  if (tags.length === 0) return;
  const next = normalizeTags([...[...tags].reverse(), ...await listRecentTags(db, aead)]).slice(0, KEPT);
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [KEY, base64.encode(aead.seal(utf8.encode(JSON.stringify(next))))]);
}

export const forgetRecentTags = (db: SqlDb) => db.runAsync('DELETE FROM settings WHERE key = ?', [KEY]);

// The ones to offer: only tags some document still has, spelled as it has them, so a deleted or
// renamed tag drops out by itself.
export function recentTagsInUse(recent: readonly string[], cards: readonly Pick<Card, 'tags'>[], limit = 3): string[] {
  const present = allTags(cards);
  return recent.flatMap((tag) => present.find((t) => sameTag(t, tag)) ?? []).slice(0, limit);
}
