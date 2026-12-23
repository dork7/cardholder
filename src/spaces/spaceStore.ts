import { Aead } from '../crypto/aead';
import { base64, toHex, utf8 } from '../crypto/bytes';
import { engine } from '../crypto/engine';
import { queueLibraryWrite } from '../storage/libraryWrites';
import { SqlDb } from '../storage/sqlDb';
import { CustomSpace, CustomSpaceId, isCustomSpaceId, isSpaceColor, sameSpaceName, SpaceColor, spaceFor, spaceName, SPACES } from './spaces';

const REGISTRY = 'customSpaces';

export class SpaceNameError extends Error {}

export async function listCustomSpaces(db: SqlDb, aead: Aead): Promise<CustomSpace[]> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [REGISTRY]);
  return row ? JSON.parse(utf8.decode(aead.open(base64.decode(row.value)))) as CustomSpace[] : [];
}

async function writeSpaces(db: SqlDb, aead: Aead, spaces: CustomSpace[], at: number) {
  const sealed = base64.encode(aead.seal(utf8.encode(JSON.stringify(spaces))));
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [REGISTRY, sealed]);
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['documentsChangedAt', String(at)]);
}

export async function currentSpaceId(db: SqlDb, aead: Aead, id: unknown) {
  return spaceFor(id, isCustomSpaceId(id) ? await listCustomSpaces(db, aead) : []).id;
}

// Called from the document import transaction. Imported records with a coincident name
// are mapped to the local Space. Keeping the local identity preserves its existing assignments.
export async function importSpaces(db: SqlDb, aead: Aead, incoming: CustomSpace[], replace: boolean, at: number) {
  const previous = await listCustomSpaces(db, aead);
  const local = replace ? [] : previous;
  const ids = new Map<CustomSpaceId, CustomSpaceId>();
  const originalCount = local.length;
  for (const space of incoming) {
    const match = local.find(({ id }) => id === space.id) ?? local.find(({ name }) => sameSpaceName(name, space.name));
    ids.set(space.id, match?.id ?? space.id);
    if (!match) local.push(space);
  }
  if ((replace && previous.length) || local.length !== originalCount) await writeSpaces(db, aead, local, at);
  return ids;
}

export function createSpaceStore(db: SqlDb, aead: Aead, now: () => number) {
  const list = () => listCustomSpaces(db, aead);
  const save = (id: CustomSpaceId | null, rawName: string, color: SpaceColor) => queueLibraryWrite(db, async () => {
    const name = spaceName(rawName);
    if (!name) throw new SpaceNameError('Invalid Space name');
    if (!isSpaceColor(color)) throw new Error('Invalid Space colour');
    const spaces = await list();
    if (id && !spaces.some((space) => space.id === id)) throw new Error('Space no longer exists');
    if (SPACES.some((space) => sameSpaceName(space.name, name)) ||
        spaces.some((space) => space.id !== id && sameSpaceName(space.name, name))) {
      throw new SpaceNameError('Space name is already in use');
    }
    const entry: CustomSpace = { id: id ?? `space_${toHex(engine.randomBytes(16))}`, name, color };
    const next = id ? spaces.map((space) => space.id === id ? entry : space) : [...spaces, entry];
    await db.withTransactionAsync(() => writeSpaces(db, aead, next, now()));
    return entry;
  });

  const remove = (id: CustomSpaceId, documents: 'keep' | 'delete' = 'keep') => queueLibraryWrite(db, () => db.withTransactionAsync(async () => {
    const spaces = await list();
    if (!spaces.some((space) => space.id === id)) return;
    const at = now();
    // All records are reassigned before the Space disappears, including ones already in Recently
    // deleted, so restoring a document later always returns it to a real Space.
    const cardRows = await db.getAllAsync<{ id: string; payload: Uint8Array; deleted_at: number | null }>('SELECT id, payload, deleted_at FROM cards', []);
    const deletedIds = new Set<string>();
    for (const row of cardRows) {
      const fields = JSON.parse(utf8.decode(aead.open(row.payload)));
      if (fields.spaceId !== id) continue;
      const payload = aead.seal(utf8.encode(JSON.stringify({ ...fields, spaceId: 'personal' })));
      if (documents === 'delete' && row.deleted_at === null) {
        deletedIds.add(row.id);
        await db.runAsync('UPDATE cards SET payload = ?, deleted_at = ? WHERE id = ?', [payload, at, row.id]);
      } else {
        await db.runAsync('UPDATE cards SET payload = ? WHERE id = ?', [payload, row.id]);
      }
    }
    let notesChanged = false;
    const noteRows = await db.getAllAsync<{ id: string; payload: Uint8Array }>('SELECT id, payload FROM notes', []);
    for (const row of noteRows) {
      const fields = JSON.parse(utf8.decode(aead.open(row.payload)));
      const inSpace = fields.spaceId === id;
      const linkedToDeleted = deletedIds.has(fields.documentId);
      if (!inSpace && !linkedToDeleted) continue;
      const payload = aead.seal(utf8.encode(JSON.stringify({
        ...fields,
        ...(inSpace && { spaceId: 'personal' }),
        ...(linkedToDeleted && { documentId: null }),
      })));
      await db.runAsync('UPDATE notes SET payload = ? WHERE id = ?', [payload, row.id]);
      notesChanged = true;
    }
    if (notesChanged) {
      await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('notesChangedAt', ?)", [String(at)]);
    }
    await writeSpaces(db, aead, spaces.filter((space) => space.id !== id), at);
  }));

  return { list, save, remove };
}

export type SpaceStore = ReturnType<typeof createSpaceStore>;
