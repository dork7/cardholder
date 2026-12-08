import { CardStore } from '../../cards/cardStore';
import { displayName } from '../../cards/display';
import { Card, CardImage, CardPdf, Person } from '../../cards/types';
import { FOLDER_NAME_MAX_LENGTH, NAME_MAX_LENGTH } from '../../config';
import { base64, toHex, utf8 } from '../../crypto/bytes';
import { engine } from '../../crypto/engine';
import { Note, NoteStore } from '../../notes/noteStore';
import { Space, spaceFor, SPACES } from '../../spaces/spaces';
import { strings } from '../../strings';
import { BackupCard } from '../backupFile';
import { backupEntry } from '../backupService';
import { DriveClient, DriveError } from './driveApi';

// Readable Drive backup (#177): a plain mirror of the app's Spaces, documents and notes inside the
// "Doc Keeper Backups" folder, beside the encrypted .cardholder path in driveBackup.ts.
//
//   Doc Keeper Backups/<Space>/<Document>/front.jpg, back.jpg, photo.jpg or <Document>.pdf, details.json
//   Doc Keeper Backups/<Space>/Notes/<Note title>.md
//
// Only Drive ids recorded in the MirrorState are ever changed: later runs replace, rename or move them.

export type DocumentFileRole = 'front' | 'back' | 'pdf' | 'profilePhoto' | 'details';

export interface MirrorFile {
  id: string; // Drive file id
  name: string; // the name it was given in Drive
  fingerprint: string; // sha256 of the bytes last uploaded, so a later run can tell what changed
}

// What this setup made in Drive, saved with the Drive backup settings. Keys are app ids.
export interface MirrorState {
  spaces: Record<string, { folderId: string; name: string; notesFolderId: string | null }>;
  documents: Record<string, { folderId: string; name: string; spaceId: string; files: Partial<Record<DocumentFileRole, MirrorFile>> }>;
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
const json = (value: unknown) => utf8.encode(`${JSON.stringify(value, null, 2)}\n`);
const notFound = (error: unknown) => error instanceof DriveError && error.kind === 'not-found';

interface Source {
  store: CardStore;
  notes: NoteStore;
}

// Uploads the whole library into rootId. `saved` is called after every new Drive id is recorded in
// state, so a run that fails partway leaves nothing unrecorded and the next run reuses it.
export async function mirrorLibrary(drive: DriveClient, rootId: string, state: MirrorState, source: Source, saved: () => Promise<void>) {
  const { store } = source;
  const custom = await store.spaces.list();
  const spaces: Space[] = [...SPACES, ...custom];
  const [cards, notes, people, folders] = await Promise.all([store.list(), source.notes.list(), store.listPeople(), store.listFolders()]);

  // A recorded folder is kept (renamed or moved into place); a missing one is made again.
  async function folder(recorded: { folderId: string; name: string } | undefined, name: string, parentId: string, moved: boolean) {
    if (recorded && await drive.folderExists(recorded.folderId)) {
      if (recorded.name !== name) await drive.rename(recorded.folderId, name);
      if (moved) await drive.move(recorded.folderId, parentId);
      return { id: recorded.folderId, fresh: false };
    }
    return { id: await drive.createFolder(name, parentId), fresh: true };
  }

  // Replaces a recorded file's contents (renaming or moving it if needed), or uploads a new one.
  async function file(recorded: MirrorFile | undefined, parentId: string, name: string, bytes: Uint8Array, moved: boolean, record: (file: MirrorFile) => Promise<void>) {
    if (recorded) {
      try {
        await drive.replace(recorded.id, bytes);
        if (recorded.name !== name) await drive.rename(recorded.id, name);
        if (moved) await drive.move(recorded.id, parentId);
        await record({ id: recorded.id, name, fingerprint: fingerprint(bytes) });
        return;
      } catch (error) {
        if (!notFound(error)) throw error;
      }
    }
    await record({ id: await drive.upload(parentId, name, bytes), name, fingerprint: fingerprint(bytes) });
  }

  const spaceNames = uniqueNames(spaces, (space) => safeName(space.name, FOLDER_NAME_MAX_LENGTH, space.id), FOLDER_NAME_MAX_LENGTH);
  for (const space of spaces) {
    const recorded = state.spaces[space.id];
    const made = await folder(recorded, spaceNames.get(space)!, rootId, false);
    state.spaces[space.id] = { folderId: made.id, name: spaceNames.get(space)!, notesFolderId: made.fresh ? null : recorded?.notesFolderId ?? null };
    await saved();
  }

  for (const space of spaces) {
    const spaceFolder = state.spaces[space.id].folderId;
    const inSpace = cards.filter((card) => spaceFor(card.spaceId, custom).id === space.id).sort(byCreated);
    const names = uniqueNames(inSpace, (card) => safeName(displayName(card), NAME_MAX_LENGTH, strings.card.unnamed), NAME_MAX_LENGTH, [NOTES_FOLDER]);
    for (const card of inSpace) await mirrorDocument(card, space, spaceFolder, names.get(card)!);

    const spaceNotes = notes.filter((note) => spaceFor(note.spaceId, custom).id === space.id).sort(byCreated);
    if (spaceNotes.length) await mirrorNotes(space, spaceNotes);
  }

  async function mirrorDocument(card: Card, space: Space, spaceFolder: string, name: string) {
    const entry: BackupCard = await backupEntry(store, card, folders);
    const recorded = state.documents[card.id];
    const moved = !!recorded && recorded.spaceId !== space.id;
    const made = await folder(recorded, name, spaceFolder, moved);
    const doc = { folderId: made.id, name, spaceId: space.id, files: made.fresh ? {} : { ...recorded?.files } };
    state.documents[card.id] = doc;
    await saved();

    const { images } = entry;
    const contents: { role: Exclude<DocumentFileRole, 'details'>; name: string; base64: string }[] = images.pdf
      ? [{ role: 'pdf', name: `${safeName(displayName(card), NAME_MAX_LENGTH, strings.card.unnamed)}.pdf`, base64: images.pdf.pdfBase64 }]
      : [{ role: 'front', name: 'front.jpg', base64: images.front.jpegBase64 },
        ...(images.back ? [{ role: 'back' as const, name: 'back.jpg', base64: images.back.jpegBase64 }] : [])];
    if (images.profilePhoto) contents.push({ role: 'profilePhoto', name: 'photo.jpg', base64: images.profilePhoto.jpegBase64 });

    const aspect = (image: CardImage | null | undefined) => image ? { aspect: image.aspect } : null;
    const details: DocumentDetails = {
      version: 1,
      card: entry.card,
      images: {
        front: { aspect: images.front.aspect },
        back: aspect(images.back),
        pdf: images.pdf ? { pageCount: images.pdf.pageCount, coverPage: images.pdf.coverPage } : null,
        ...(images.profilePhoto && { profilePhoto: { aspect: images.profilePhoto.aspect } }),
      },
      files: Object.fromEntries(contents.map((item) => [item.role, item.name])),
      person: people.find((person) => person.id === entry.card.personId) ?? null,
      space,
    };
    const uploads = [...contents.map((item) => ({ ...item, bytes: base64.decode(item.base64) })),
      { role: 'details' as const, name: 'details.json', bytes: json(details) }];

    for (const item of uploads) {
      await file(doc.files[item.role], made.id, item.name, item.bytes, false, async (mirrored) => {
        doc.files[item.role] = mirrored;
        await saved();
      });
    }
    // A file the document no longer has (a removed back, a PDF turned photo) goes to Drive's trash.
    for (const role of Object.keys(doc.files) as DocumentFileRole[]) {
      if (uploads.some((item) => item.role === role)) continue;
      await drive.trash(doc.files[role]!.id).catch((error) => { if (!notFound(error)) throw error; });
      delete doc.files[role];
      await saved();
    }
  }

  async function mirrorNotes(space: Space, spaceNotes: Note[]) {
    const entry = state.spaces[space.id];
    const made = await folder(entry.notesFolderId ? { folderId: entry.notesFolderId, name: NOTES_FOLDER } : undefined, NOTES_FOLDER, entry.folderId, false);
    entry.notesFolderId = made.id;
    await saved();
    const names = uniqueNames(spaceNotes, (note) => safeName(note.title, NAME_MAX_LENGTH, strings.notes.untitled), NAME_MAX_LENGTH);
    for (const note of spaceNotes) {
      // A fresh Notes folder means the old one, with this Space's note files, is gone.
      const recorded = made.fresh && state.notes[note.id]?.spaceId === space.id ? undefined : state.notes[note.id];
      await file(recorded, made.id, `${names.get(note)}.md`, utf8.encode(noteMarkdown(note, space)), !!recorded && recorded.spaceId !== space.id,
        async (mirrored) => {
          state.notes[note.id] = { ...mirrored, spaceId: space.id };
          await saved();
        });
    }
  }
}
