import { NoteStore } from '../notes/noteStore';
import { CardStore } from '../cards/cardStore';
import { Card, Folder } from '../cards/types';
import { convertFolderToTag } from '../cards/folderMigration';
import { samePersonName } from '../people/names';
import { strings } from '../strings';
import { BackupCard, BackupSnapshot, decodeBackup } from './backupFile';

export type ImportMode = 'merge' | 'replace' | ReadonlySet<string>;

export interface RestoreConflict {
  key: string;
  kind: 'document' | 'note' | 'person';
  currentName: string;
  backupName: string;
}

export interface ImportResult {
  added: number;
  skipped: number;
  notesAdded: number;
  notesSkipped: number;
}

export interface VerifiedBackup {
  exportedAt: number;
  documents: number;
  notes: number;
}

// Authenticate and validate with the exact restore parser, then retain only non-sensitive summary
// data. No store or settings handle enters this path, so verification cannot import anything.
export async function verifyBackup(bytes: Uint8Array, passphrase: string): Promise<VerifiedBackup> {
  const snapshot = await decodeBackup(bytes, passphrase);
  return { exportedAt: snapshot.exportedAt, documents: snapshot.cards.length, notes: snapshot.notes?.length ?? 0 };
}

// One document as the backup format stores it (the restore parser's shape), with its pictures and PDF.
export async function backupEntry(store: CardStore, card: Card, folders: Folder[]): Promise<BackupCard> {
  const front = await store.loadImage(card.id, 'front');
  if (!front) throw new Error(`Card ${card.id} has no front image`);
  const thumb = (await store.loadImage(card.id, 'thumb')) ?? front;
  const back = card.hasBack && card.backAspect ? await store.loadImage(card.id, 'back') : null;
  // A PDF whose file has gone is kept as a photo card of its cover page.
  const pdf = card.pdf ? await store.loadPdf(card.id) : null;
  const profilePhoto = card.profile ? await store.loadImage(card.id, 'profilePhoto') : null;
  return {
    card: convertFolderToTag({ ...card, hasBack: back !== null, backAspect: back ? card.backAspect : null, pdf: pdf ? card.pdf : null }, folders),
    images: {
      front: { jpegBase64: front, aspect: card.frontAspect, thumbJpegBase64: thumb },
      back: back && card.backAspect ? { jpegBase64: back, aspect: card.backAspect } : null,
      ...(profilePhoto && { profilePhoto: { jpegBase64: profilePhoto, aspect: 1 } }),
      pdf: pdf && card.pdf ? { ...card.pdf, pdfBase64: pdf } : null,
    },
  };
}

export async function buildSnapshot(store: CardStore, now: number, notes?: NoteStore): Promise<BackupSnapshot> {
  const cards: BackupCard[] = [];
  const folders = await store.listFolders();
  for (const card of await store.list()) cards.push(await backupEntry(store, card, folders));
  const spaces = await store.spaces.list();
  const savedTags = await store.tags.list();
  return { formatVersion: 1, exportedAt: now, cards, folders: [], people: await store.listPeople(), notes: notes ? await notes.list() : [],
    ...(spaces.length > 0 && { spaces }), ...(savedTags.length > 0 && { savedTags }) };
}

// The snapshot must come from decodeBackup, which has already validated every card.
export async function applySnapshot(store: CardStore, snapshot: BackupSnapshot, mode: ImportMode, notes?: NoteStore): Promise<ImportResult> {
  const converted = snapshot.cards.map(({ card, images }) => ({ card: convertFolderToTag(card, snapshot.folders), images }));
  const incomingNotes = snapshot.notes ?? [];
  if (incomingNotes.length && !notes) throw new Error('Note store required to restore notes');
  if (mode === 'replace') {
    await store.insertMany(converted, { replace: true, people: snapshot.people, spaces: snapshot.spaces, notes: incomingNotes, notesBackedUpAt: snapshot.exportedAt });
    await store.tags.replace(snapshot.savedTags ?? []);
    return { added: snapshot.cards.length, skipped: 0, notesAdded: incomingNotes.length, notesSkipped: 0 };
  }
  const plan = await planRestore(store, { ...snapshot, cards: converted }, notes);
  const selected = mode === 'merge' ? new Set<string>() : mode;
  const replaceCards = new Set<string>();
  const replacePeople = new Set<string>();
  const replaceNotes = new Set<string>();
  const accepts = (id: string, conflict: RestoreConflict | undefined, replaceIds: Set<string>) => {
    if (!conflict) return true;
    if (!selected.has(conflict.key)) return false;
    replaceIds.add(id);
    return true;
  };
  const cards = plan.cards.filter(({ entry, conflict }) => accepts(entry.card.id, conflict, replaceCards)).map(({ entry }) => entry);
  const people = plan.people.filter(({ entry, conflict }) => accepts(entry.id, conflict, replacePeople)).map(({ entry }) => entry);
  const restoredNotes = plan.notes.filter(({ entry, conflict }) => accepts(entry.id, conflict, replaceNotes)).map(({ entry }) => entry);
  if (cards.length || people.length || restoredNotes.length || snapshot.spaces?.length) {
    await store.insertMany(cards, { replace: false, people, spaces: snapshot.spaces, notes: restoredNotes, notesBackedUpAt: snapshot.exportedAt, replaceCards, replacePeople, replaceNotes });
  }
  if (snapshot.savedTags?.length) await store.tags.replace([...await store.tags.list(), ...snapshot.savedTags]);
  return {
    added: cards.length,
    skipped: snapshot.cards.length - cards.length,
    notesAdded: restoredNotes.length,
    notesSkipped: incomingNotes.length - restoredNotes.length,
  };
}

function conflictFor(kind: RestoreConflict['kind'], id: string, backupName: string, currentName: string): RestoreConflict {
  return { key: `${kind}:${id}`, kind, backupName, currentName };
}

async function planRestore(store: CardStore, snapshot: BackupSnapshot, notes?: NoteStore) {
  const [ids, current, deleted, currentPeople, currentNotes] = await Promise.all([
    store.ids(), store.list(), store.listRecentlyDeleted(), store.listPeople(), notes?.list() ?? [],
  ]);
  const usedIds = new Set(ids);
  const cardsById = new Map([...current, ...deleted].map((card) => [card.id, card]));
  const profiles = new Map(current.filter((card) => card.profile && card.personId).map((card) => [card.personId, card]));
  const peopleById = new Map(currentPeople.map((person) => [person.id, person]));
  const notesById = new Map(currentNotes.map((note) => [note.id, note]));

  const personIds = new Map<string, string>();
  const people = (snapshot.people ?? []).map((person) => {
    const match = peopleById.get(person.id) ?? currentPeople.find((entry) => samePersonName(entry.name, person.name));
    const id = match?.id ?? person.id;
    personIds.set(person.id, id);
    return { entry: { ...person, id }, conflict: match && conflictFor('person', id, person.name, match.name) };
  });

  const cardIds = new Map<string, string>();
  const cards = snapshot.cards.map(({ card, images }) => {
    const personId = card.personId ? personIds.get(card.personId) ?? null : null;
    const profile = card.profile && personId ? profiles.get(personId) : undefined;
    const id = profile?.id ?? card.id;
    const match = cardsById.get(id);
    cardIds.set(card.id, id);
    return {
      entry: { card: { ...card, id, personId }, images },
      conflict: usedIds.has(id) ? conflictFor('document', id, card.name, match?.name ?? card.name) : undefined,
    };
  });

  const incomingNotes = (snapshot.notes ?? []).map((note) => {
    const match = notesById.get(note.id);
    return {
      entry: { ...note, documentId: note.documentId ? cardIds.get(note.documentId) ?? note.documentId : null },
      conflict: match && conflictFor('note', note.id, note.title || strings.notes.untitled, match.title || strings.notes.untitled),
    };
  });
  return { cards, people, notes: incomingNotes };
}

export async function findRestoreConflicts(store: CardStore, snapshot: BackupSnapshot, notes?: NoteStore): Promise<RestoreConflict[]> {
  const plan = await planRestore(store, snapshot, notes);
  return [...plan.cards, ...plan.notes, ...plan.people].flatMap(({ conflict }) => conflict ? [conflict] : []);
}
