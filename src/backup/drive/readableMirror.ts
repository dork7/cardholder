import { CardStore } from '../../cards/cardStore';
import { displayName } from '../../cards/display';
import { convertFolderToTag } from '../../cards/folderMigration';
import { Card, CardPdf, Person } from '../../cards/types';
import { FOLDER_NAME_MAX_LENGTH, NAME_MAX_LENGTH } from '../../config';
import { base64, toHex, utf8 } from '../../crypto/bytes';
import { engine } from '../../crypto/engine';
import { Note, NoteStore } from '../../notes/noteStore';
import { CustomSpace, isCustomSpaceId, Space, spaceFor, SPACE_COLORS, SPACES, storedSpaceId } from '../../spaces/spaces';
import { strings } from '../../strings';
import { BackupCard } from '../backupFile';
import { backupEntry } from '../backupService';
import { DriveClient, DriveError, DriveFile } from './driveApi';

// Readable Drive backup (#177): a plain mirror of the app's Spaces, documents and notes inside the
// "Doc Keeper Backups" folder, beside the encrypted .cardholder path in driveBackup.ts.
//
//   Doc Keeper Backups/<Space>/<Document>/front.jpg, back.jpg, photo.jpg or <Document>.pdf, details.json
//   Doc Keeper Backups/<Space>/Notes/<Note title>.md
//
// Only Drive ids recorded in the MirrorState are ever changed: later runs replace, rename, move or trash
// them, and only where the app differs from what was recorded (#181) or Drive differs from the app (#182).
// Nothing is ever deleted for good, and nothing in Drive ever changes the app.

export type DocumentFileRole = 'front' | 'back' | 'pdf' | 'profilePhoto' | 'details';

export interface MirrorFile {
  id: string; // Drive file id
  name: string; // the name it was given in Drive
  fingerprint: string; // sha256 of the bytes last uploaded, so a later run can tell what changed
  // md5 of the bytes last uploaded, which Drive reports as md5Checksum: a different one means the file
  // was changed in Drive (#182). Missing in a mirror recorded before #182 until a run reads Drive's.
  md5?: string;
}

export interface MirrorDocument {
  folderId: string;
  name: string;
  spaceId: string;
  files: Partial<Record<DocumentFileRole, MirrorFile>>;
  // The document's updatedAt when all its files were last mirrored. While it hasn't moved, its pictures
  // and PDF haven't changed, so a run needn't load them (#181).
  updatedAt?: number;
}

// What this setup made in Drive, saved with the Drive backup settings. Keys are app ids.
export interface MirrorState {
  spaces: Record<string, { folderId: string; name: string; notesFolderId: string | null; customSpace?: CustomSpace }>;
  documents: Record<string, MirrorDocument>;
  notes: Record<string, MirrorFile & { spaceId: string }>;
}

export const emptyMirror = (): MirrorState => ({ spaces: {}, documents: {}, notes: {} });

export function isMirrorState(value: unknown): value is MirrorState {
  const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  return isRecord(value) && isRecord(value.spaces) && isRecord(value.documents) && isRecord(value.notes);
}

// details.json: the document's record in the backup format's shape (BackupCard), with the picture and
// PDF bytes taken out and the names of its files in the folder added. Restore puts the bytes back
// (entryFromDetails) and hands the result to the backup parser.
export interface DocumentDetails {
  version: 1;
  card: Card;
  images: {
    front: { aspect: number };
    back: { aspect: number } | null;
    pdf: CardPdf | null;
    profilePhoto?: { aspect: number };
  };
  files: Partial<Record<Exclude<DocumentFileRole, 'details'>, string>>;
  person: Person | null;
  space: Space;
}

// Base64 bytes read back from the document's folder. front is the cover picture for a PDF, which
// isn't in Drive and is rendered again on restore.
export interface DetailsBytes {
  front: string;
  back?: string;
  pdf?: string;
  profilePhoto?: string;
}

// The backup parser's record (BackupCard) rebuilt from details.json and its files. There are no
// thumbnails in Drive: the front picture stands in, as buildSnapshot does when a thumb is missing.
export function entryFromDetails(details: DocumentDetails, bytes: DetailsBytes): unknown {
  const { images } = details;
  return {
    card: details.card,
    images: {
      front: { jpegBase64: bytes.front, aspect: images.front.aspect, thumbJpegBase64: bytes.front },
      back: images.back && bytes.back ? { jpegBase64: bytes.back, aspect: images.back.aspect } : null,
      pdf: images.pdf && bytes.pdf ? { ...images.pdf, pdfBase64: bytes.pdf } : null,
      ...(images.profilePhoto && bytes.profilePhoto && { profilePhoto: { jpegBase64: bytes.profilePhoto, aspect: images.profilePhoto.aspect } }),
    },
  };
}

// --- Names ------------------------------------------------------------------------------------

// Characters Drive or common desktops can't keep in a name: / \ : and control characters.
const UNSAFE = /[/\\:\u0000-\u001f\u007f]/g;
const cut = (value: string, max: number) => [...value].slice(0, max).join('').trim();

export function safeName(raw: string, max: number, fallback: string): string {
  const name = cut(raw.replace(UNSAFE, '-').trim(), max);
  return !name || /^\.+$/.test(name) ? fallback : name;
}

const fold = (name: string) => name.normalize('NFKC').toLocaleLowerCase();

// Gives each item a name no other item (or reserved name) in the folder has, ignoring case:
// the first keeps its name, later ones get " (2)", " (3)"… Items must come in a stable order.
function uniqueNames<T>(items: T[], nameOf: (item: T) => string, max: number, reserved: string[] = []): Map<T, string> {
  const taken = new Set(reserved.map(fold));
  const out = new Map<T, string>();
  for (const item of items) {
    const base = nameOf(item);
    let name = base;
    for (let n = 2; taken.has(fold(name)); n++) {
      const suffix = ` (${n})`;
      name = `${cut(base, max - suffix.length)}${suffix}`;
    }
    taken.add(fold(name));
    out.set(item, name);
  }
  return out;
}

const byCreated = <T extends { createdAt: number; id: string }>(a: T, b: T) =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const NOTES_FOLDER = 'Notes';

// A document's picture and PDF files, in the order details.json lists them.
const ROLES = ['pdf', 'front', 'back', 'profilePhoto'] as const;

// --- Notes ------------------------------------------------------------------------------------

const iso = (ms: number) => new Date(ms).toISOString();

// YAML front matter (every value is JSON, which YAML reads as is), then the title as a heading and
// the text. The title is in the front matter too, so an untitled note round-trips. `space` is the
// note's Space in details.json's shape, so restore can rebuild a custom Space that has only notes.
export function noteMarkdown(note: Note, space: Space): string {
  const meta: [string, unknown][] = [
    ['id', note.id], ['title', note.title], ['tags', note.tags], ['documentId', note.documentId], ['pinned', note.pinned],
    ['space', 'color' in space ? { id: space.id, name: space.name, color: space.color } : { id: space.id, name: space.name }],
    ...(note.reminderAt !== undefined ? [['reminderAt', iso(note.reminderAt)] as [string, unknown]] : []),
    ...(note.draft ? [['draft', true] as [string, unknown]] : []),
    ['createdAt', iso(note.createdAt)], ['updatedAt', iso(note.updatedAt)],
  ];
  const title = note.title.trim();
  return ['---', ...meta.map(([key, value]) => `${key}: ${JSON.stringify(value)}`), '---', '',
    ...(title ? [`# ${title}`, ''] : []), note.body, ''].join('\n');
}

// --- The mirror run ---------------------------------------------------------------------------

const fingerprint = (bytes: Uint8Array) => toHex(engine.createHash('sha256').update(bytes).digest());
const md5 = (bytes: Uint8Array) => toHex(engine.createHash('md5').update(bytes).digest());
const json = (value: unknown) => utf8.encode(`${JSON.stringify(value, null, 2)}\n`);
const notFound = (error: unknown) => error instanceof DriveError && error.kind === 'not-found';

interface Source {
  store: CardStore;
  notes: NoteStore;
}

// Brings the mirror in rootId up to date with the library, changing only what differs from `state`:
//   - new documents and notes are uploaded; a file whose bytes hash to its recorded fingerprint is left as is;
//   - renamed documents, notes and Spaces are renamed, and documents and notes in another Space moved;
//   - a document in Recently deleted is left where it is; once it has left (erased) its folder is trashed;
//   - a deleted note is trashed; a deleted custom Space's folder is trashed once no recorded item is in it;
//   - drift in Drive is put back (#182): a recorded file or folder renamed or moved there gets its name and
//     place back, a changed file its contents, and one trashed or deleted is made again.
// `saved` is called after every change to state, so a run that fails partway leaves nothing unrecorded
// and the next run reuses it.
export async function mirrorLibrary(drive: DriveClient, rootId: string, state: MirrorState, source: Source, saved: () => Promise<void>) {
  const { store } = source;
  const custom = await store.spaces.list();
  const spaces: Space[] = [...SPACES, ...custom];
  const [cards, notes, people, folders, recentlyDeleted] = await Promise.all([
    store.list(), source.notes.list(), store.listPeople(), store.listFolders(), store.listRecentlyDeleted(),
  ]);

  // Drive's view of the mirror, read as the run goes: one listing per recorded folder, and a lookup only
  // for a recorded id that isn't in the folder it belongs in. A folder made in this run is known empty.
  const listings = new Map<string, Promise<Map<string, DriveFile>>>();
  const lookups = new Map<string, Promise<DriveFile | null>>();
  const children = (folderId: string) => {
    if (!listings.has(folderId)) listings.set(folderId, drive.list(folderId).then((found) => new Map(found.map((f) => [f.id, f]))));
    return listings.get(folderId)!;
  };
  // Where a recorded id is: in parentId, somewhere else in Drive (moved there, by the app or the user),
  // or nowhere (trashed or deleted).
  async function locate(id: string, parentId: string): Promise<{ file: DriveFile; inPlace: boolean } | null> {
    const here = (await children(parentId)).get(id);
    if (here) return { file: here, inPlace: true };
    if (!lookups.has(id)) lookups.set(id, drive.fileInfo(id));
    const elsewhere = await lookups.get(id)!;
    return elsewhere ? { file: elsewhere, inPlace: false } : null;
  }

  // A recorded folder is kept (renamed or moved into place); a trashed or deleted one is made again.
  async function folder(recorded: { folderId: string; name: string } | undefined, name: string, parentId: string) {
    const seen = recorded && await locate(recorded.folderId, parentId);
    if (seen?.file.folder) {
      try {
        if (seen.file.name !== name) await drive.rename(seen.file.id, name);
        if (!seen.inPlace) await drive.move(seen.file.id, parentId);
        return { id: seen.file.id, fresh: false };
      } catch (error) {
        if (!notFound(error)) throw error;
      }
    }
    const id = await drive.createFolder(name, parentId);
    listings.set(id, Promise.resolve(new Map()));
    return { id, fresh: true };
  }

  // Puts a recorded file into place: its contents are replaced if `bytes` differ from what was uploaded
  // or the file was changed in Drive, and it's renamed or moved back only if needed. A file Drive no longer
  // has is uploaded again. `bytes` null means unchanged (only for a recorded file Drive hasn't changed:
  // see `drifted`): the contents are left alone.
  async function file(recorded: MirrorFile | undefined, parentId: string, name: string, bytes: Uint8Array | null, record: (file: MirrorFile) => Promise<void>) {
    const print = bytes && fingerprint(bytes);
    const seen = recorded && await locate(recorded.id, parentId);
    if (recorded && seen && !seen.file.folder) {
      try {
        const drift = edited(recorded, seen.file);
        if (drift && !bytes) throw new Error('A file changed in Drive needs its bytes');
        const replaced = bytes !== null && (print !== recorded.fingerprint || drift);
        if (replaced) await drive.replace(recorded.id, bytes);
        if (seen.file.name !== name) await drive.rename(recorded.id, name);
        if (!seen.inPlace) await drive.move(recorded.id, parentId);
        // A mirror from before #182 takes Drive's md5 as the one it uploaded.
        const next: MirrorFile = { id: recorded.id, name, fingerprint: replaced ? print! : recorded.fingerprint,
          ...((replaced || recorded.md5 || seen.file.md5Checksum) && { md5: replaced ? md5(bytes) : recorded.md5 ?? seen.file.md5Checksum }) };
        if (next.name !== recorded.name || next.fingerprint !== recorded.fingerprint || next.md5 !== recorded.md5) await record(next);
        return;
      } catch (error) {
        if (!notFound(error)) throw error;
      }
    }
    if (!bytes) throw new Error('A new Drive file needs its bytes');
    await record({ id: await drive.upload(parentId, name, bytes), name, fingerprint: print!, md5: md5(bytes) });
  }

  // Whether Drive's copy of a recorded file no longer has the bytes the app uploaded.
  const edited = (recorded: MirrorFile, found: DriveFile) => !!recorded.md5 && !!found.md5Checksum && found.md5Checksum !== recorded.md5;

  async function needsBytes(folderId: string, recorded: MirrorFile | undefined): Promise<boolean> {
    if (!recorded) return true;
    const seen = await locate(recorded.id, folderId);
    return !seen || seen.file.folder || edited(recorded, seen.file);
  }

  // Whether any recorded picture or PDF of an unchanged document needs its bytes to be put back.
  async function drifted(folderId: string, files: MirrorDocument['files']) {
    for (const role of ROLES) {
      const recorded = files[role];
      if (recorded && await needsBytes(folderId, recorded)) return true;
    }
    return false;
  }

  // Moves a recorded id to Drive's trash. One already gone needs nothing more.
  const trash = (id: string) => drive.trash(id).catch((error) => { if (!notFound(error)) throw error; });

  // A recorded document in Recently deleted stays where it is, under its recorded name, until it leaves.
  const current = new Set(cards.map((card) => card.id));
  const retained = recentlyDeleted.filter((card) => state.documents[card.id]);
  const kept = new Set(retained.map((card) => card.id));
  for (const [id, doc] of Object.entries(state.documents)) {
    if (current.has(id) || kept.has(id)) continue;
    await trash(doc.folderId);
    delete state.documents[id];
    await saved();
  }
  const keptIn = (spaceId: string) => [...kept].map((id) => state.documents[id]).filter((doc) => doc.spaceId === spaceId);

  const liveNotes = new Set(notes.map((note) => note.id));
  for (const [id, note] of Object.entries(state.notes)) {
    if (liveNotes.has(id)) continue;
    await trash(note.id);
    delete state.notes[id];
    await saved();
  }

  // A deleted custom Space's folder keeps its name while it still holds a deleted document.
  const gone = Object.keys(state.spaces).filter((id) => !spaces.some((space) => space.id === id));
  const spaceNames = uniqueNames(spaces, (space) => safeName(space.name, FOLDER_NAME_MAX_LENGTH, space.id), FOLDER_NAME_MAX_LENGTH,
    gone.filter((id) => keptIn(id).length).map((id) => state.spaces[id].name));
  for (const space of spaces) {
    const recorded = state.spaces[space.id];
    const made = await folder(recorded, spaceNames.get(space)!, rootId);
    const customSpace = 'color' in space ? space : undefined;
    const next = { folderId: made.id, name: spaceNames.get(space)!, notesFolderId: recorded?.notesFolderId ?? null,
      ...(customSpace && { customSpace }) };
    if (!recorded || made.fresh || recorded.name !== next.name || recorded.customSpace?.name !== customSpace?.name ||
        recorded.customSpace?.color !== customSpace?.color) {
      state.spaces[space.id] = next;
      await saved();
    }
  }

  for (const space of spaces) {
    const spaceFolder = state.spaces[space.id].folderId;
    const inSpace = cards.filter((card) => spaceFor(card.spaceId, custom).id === space.id).sort(byCreated);
    const names = uniqueNames(inSpace, (card) => safeName(displayName(card), NAME_MAX_LENGTH, strings.card.unnamed), NAME_MAX_LENGTH,
      [NOTES_FOLDER, ...keptIn(space.id).map((doc) => doc.name)]);
    for (const card of inSpace) await mirrorDocument(card, space, spaceFolder, names.get(card)!);

    const spaceNotes = notes.filter((note) => spaceFor(note.spaceId, custom).id === space.id).sort(byCreated);
    if (spaceNotes.length) await mirrorNotes(space, spaceNotes);
  }

  // A deleted Space may still contain the mirror of a document in Recently deleted.
  for (const id of gone) {
    if (!keptIn(id).length) continue;
    const entry = state.spaces[id];
    const made = await folder(entry, entry.name, rootId);
    if (made.fresh) {
      entry.folderId = made.id;
      await saved();
    }
  }
  for (const { deletedAt: _deletedAt, ...card } of retained) {
    const doc = state.documents[card.id];
    const entry = state.spaces[doc.spaceId];
    if (!entry) continue;
    // Older mirrors only kept the folder name. Use it if the custom Space itself is already gone.
    const customSpace = isCustomSpaceId(doc.spaceId) ? {
      id: doc.spaceId, name: entry.name, color: SPACE_COLORS[0],
    } : undefined;
    const space = entry.customSpace ?? spaceFor(doc.spaceId, customSpace ? [customSpace] : []);
    const sourceCard = storedSpaceId(card.spaceId) === space.id ? card : { ...card, spaceId: space.id };
    await mirrorDocument(sourceCard, space, entry.folderId, doc.name, true);
  }

  // Once nothing recorded is left in a deleted custom Space's folder, it goes to the trash.
  for (const id of gone) {
    if (Object.values(state.documents).some((doc) => doc.spaceId === id) || Object.values(state.notes).some((note) => note.spaceId === id)) continue;
    await trash(state.spaces[id].folderId);
    delete state.spaces[id];
    await saved();
  }

  type Content = { role: Exclude<DocumentFileRole, 'details'>; bytes: Uint8Array | null };
  interface Shape { card: Card; images: DocumentDetails['images']; contents: Content[] }

  // The document as the backup format has it, with its pictures and PDF loaded.
  async function loaded(card: Card): Promise<Shape> {
    const { card: converted, images } = await backupEntry(store, card, folders);
    const bytes = (value: string) => base64.decode(value);
    const contents: Content[] = images.pdf
      ? [{ role: 'pdf', bytes: bytes(images.pdf.pdfBase64) }]
      : [{ role: 'front', bytes: bytes(images.front.jpegBase64) }, ...(images.back ? [{ role: 'back' as const, bytes: bytes(images.back.jpegBase64) }] : [])];
    if (images.profilePhoto) contents.push({ role: 'profilePhoto', bytes: bytes(images.profilePhoto.jpegBase64) });
    return {
      card: converted,
      images: {
        front: { aspect: images.front.aspect },
        back: images.back ? { aspect: images.back.aspect } : null,
        pdf: images.pdf ? { pageCount: images.pdf.pageCount, coverPage: images.pdf.coverPage } : null,
        ...(images.profilePhoto && { profilePhoto: { aspect: images.profilePhoto.aspect } }),
      },
      contents,
    };
  }

  // The same, for a document unchanged since its files were mirrored: what backupEntry found then is
  // what the recorded files say, so nothing needs loading. Must match `loaded` exactly.
  function unchanged(card: Card, files: MirrorDocument['files']): Shape {
    const has = (role: DocumentFileRole) => !!files[role];
    const back = has('back') && card.backAspect ? { aspect: card.backAspect } : null;
    return {
      card: convertFolderToTag({ ...card, hasBack: back !== null, backAspect: back ? card.backAspect : null, pdf: has('pdf') ? card.pdf : null }, folders),
      images: {
        front: { aspect: card.frontAspect },
        back,
        pdf: has('pdf') && card.pdf ? { pageCount: card.pdf.pageCount, coverPage: card.pdf.coverPage } : null,
        ...(has('profilePhoto') && { profilePhoto: { aspect: 1 } }),
      },
      contents: ROLES.filter(has).map((role) => ({ role, bytes: null })),
    };
  }

  async function mirrorDocument(card: Card, space: Space, spaceFolder: string, name: string, inRecentlyDeleted = false) {
    const recorded = state.documents[card.id];
    const made = await folder(recorded, name, spaceFolder);
    // Unchanged since its files were last mirrored, and as they were in Drive, so its pictures and PDF
    // needn't be loaded.
    const same = !made.fresh && recorded?.updatedAt === card.updatedAt && !await drifted(made.id, recorded.files);
    const doc: MirrorDocument = { folderId: made.id, name, spaceId: space.id, files: { ...recorded?.files },
      ...(same && { updatedAt: card.updatedAt }) };
    state.documents[card.id] = doc;
    if (!same || recorded.spaceId !== space.id || recorded.name !== name) await saved();

    const activeFileName = (role: Content['role']) => role === 'pdf'
      ? `${safeName(displayName(card), NAME_MAX_LENGTH, strings.card.unnamed)}.pdf`
      : { front: 'front.jpg', back: 'back.jpg', profilePhoto: 'photo.jpg' }[role];
    const fileName = (role: Content['role']) => (inRecentlyDeleted ? doc.files[role]?.name : undefined) ?? activeFileName(role);

    const put = async (shape: Shape) => {
      const details: DocumentDetails = {
        version: 1,
        card: shape.card,
        images: shape.images,
        files: Object.fromEntries(shape.contents.map((item) => [item.role, fileName(item.role)])),
        person: people.find((person) => person.id === shape.card.personId) ?? null,
        space,
      };
      // Keep a retained copy's metadata as it was unless Drive lost or changed it.
      const detailsBytes = !inRecentlyDeleted || await needsBytes(made.id, doc.files.details) ? json(details) : null;
      const uploads = [...shape.contents.map((item) => ({ ...item, name: fileName(item.role) })),
        { role: 'details' as const, name: 'details.json', bytes: detailsBytes }];
      for (const item of uploads) {
        await file(doc.files[item.role], made.id, item.name, item.bytes, async (mirrored) => {
          doc.files[item.role] = mirrored;
          await saved();
        });
      }
      // A file the document no longer has (a removed back, a PDF turned photo) goes to Drive's trash.
      for (const role of Object.keys(doc.files) as DocumentFileRole[]) {
        if (uploads.some((item) => item.role === role)) continue;
        await trash(doc.files[role]!.id);
        delete doc.files[role];
        await saved();
      }
    };

    await put(same ? unchanged(card, doc.files) : await loaded(card));
    if (!same) {
      doc.updatedAt = card.updatedAt;
      await saved();
    }
  }

  async function mirrorNotes(space: Space, spaceNotes: Note[]) {
    const entry = state.spaces[space.id];
    const made = await folder(entry.notesFolderId ? { folderId: entry.notesFolderId, name: NOTES_FOLDER } : undefined, NOTES_FOLDER, entry.folderId);
    if (entry.notesFolderId !== made.id) {
      entry.notesFolderId = made.id;
      await saved();
    }
    const names = uniqueNames(spaceNotes, (note) => safeName(note.title, NAME_MAX_LENGTH, strings.notes.untitled), NAME_MAX_LENGTH);
    for (const note of spaceNotes) {
      await file(state.notes[note.id], made.id, `${names.get(note)}.md`, utf8.encode(noteMarkdown(note, space)), async (mirrored) => {
        state.notes[note.id] = { ...mirrored, spaceId: space.id };
        await saved();
      });
      if (state.notes[note.id].spaceId !== space.id) {
        state.notes[note.id] = { ...state.notes[note.id], spaceId: space.id };
        await saved();
      }
    }
  }
}
