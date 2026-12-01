import { NoteStore } from '../notes/noteStore';
import { CardStore } from '../cards/cardStore';
import { convertFolderToTag } from '../cards/folderMigration';
import { samePersonName } from '../people/names';
import { BackupCard, BackupSnapshot, decodeBackup } from './backupFile';

export type ImportMode = 'merge' | 'replace';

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

export async function buildSnapshot(store: CardStore, now: number, notes?: NoteStore): Promise<BackupSnapshot> {
  const cards: BackupCard[] = [];
  const folders = await store.listFolders();
  for (const card of await store.list()) {
    const front = await store.loadImage(card.id, 'front');
    if (!front) throw new Error(`Card ${card.id} has no front image`);
    const thumb = (await store.loadImage(card.id, 'thumb')) ?? front;
    const back = card.hasBack && card.backAspect ? await store.loadImage(card.id, 'back') : null;
    // A PDF whose file has gone is kept as a photo card of its cover page.
    const pdf = card.pdf ? await store.loadPdf(card.id) : null;
    const profilePhoto = card.profile ? await store.loadImage(card.id, 'profilePhoto') : null;
    cards.push({
      card: convertFolderToTag({ ...card, hasBack: back !== null, backAspect: back ? card.backAspect : null, pdf: pdf ? card.pdf : null }, folders),
      images: {
        front: { jpegBase64: front, aspect: card.frontAspect, thumbJpegBase64: thumb },
        back: back && card.backAspect ? { jpegBase64: back, aspect: card.backAspect } : null,
        ...(profilePhoto && { profilePhoto: { jpegBase64: profilePhoto, aspect: 1 } }),
        pdf: pdf && card.pdf ? { ...card.pdf, pdfBase64: pdf } : null,
      },
    });
  }
  const spaces = await store.spaces.list();
  return { formatVersion: 1, exportedAt: now, cards, folders: [], people: await store.listPeople(), notes: notes ? await notes.list() : [], ...(spaces.length > 0 && { spaces }) };
}

// The snapshot must come from decodeBackup, which has already validated every card.
export async function applySnapshot(store: CardStore, snapshot: BackupSnapshot, mode: ImportMode, notes?: NoteStore): Promise<ImportResult> {
  const converted = snapshot.cards.map(({ card, images }) => ({ card: convertFolderToTag(card, snapshot.folders), images }));
  const incomingNotes = snapshot.notes ?? [];
  if (incomingNotes.length && !notes) throw new Error('Note store required to restore notes');
  const existingNotes = new Set(notes ? (await notes.list()).map((note) => note.id) : []);
  const notesAdded = mode === 'replace' ? incomingNotes.length : incomingNotes.filter((note) => !existingNotes.has(note.id)).length;
  const notesSkipped = incomingNotes.length - notesAdded;
  if (mode === 'replace') {
    await store.insertMany(converted, { replace: true, people: snapshot.people, spaces: snapshot.spaces, notes: incomingNotes, notesBackedUpAt: snapshot.exportedAt });
    return { added: snapshot.cards.length, skipped: 0, notesAdded, notesSkipped };
  }
  const existing = new Set(await store.ids());
  const currentPeople = await store.listPeople();
  const currentCards = await store.list();
  const personMap = new Map((snapshot.people ?? []).map((person) => [person.id,
    currentPeople.find((current) => current.id === person.id || samePersonName(current.name, person.name))?.id ?? person.id]));
  const remapped = converted.map(({ card, images }) => ({
    card: { ...card, personId: card.personId ? personMap.get(card.personId) ?? null : null }, images,
  }));
  const profiledPeople = new Set(currentCards.filter((card) => card.profile && card.personId).map((card) => card.personId));
  const fresh = remapped.filter((entry) => {
    if (existing.has(entry.card.id)) return false;
    if (entry.card.profile && entry.card.personId) {
      if (profiledPeople.has(entry.card.personId)) return false;
      profiledPeople.add(entry.card.personId);
    }
    return true;
  });
  const newPeople = (snapshot.people ?? []).filter((person) =>
    personMap.get(person.id) === person.id && !currentPeople.some((current) => current.id === person.id));
  if (fresh.length > 0 || newPeople.length > 0 || notesAdded > 0 || snapshot.spaces?.length) {
    await store.insertMany(fresh, { replace: false, people: newPeople, spaces: snapshot.spaces, notes: incomingNotes, notesBackedUpAt: snapshot.exportedAt });
  }
  return { added: fresh.length, skipped: snapshot.cards.length - fresh.length, notesAdded, notesSkipped };
}
