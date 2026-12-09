import { FrontImage, PdfDocument } from '../../cards/types';
import { FOLDER_NAME_MAX_LENGTH } from '../../config';
import { base64, utf8 } from '../../crypto/bytes';
import { Note } from '../../notes/noteStore';
import { isCustomSpaceId, sameSpaceName, Space, SPACES } from '../../spaces/spaces';
import { BackupSnapshot, parseSnapshot } from '../backupFile';
import { DriveClient, DriveFile } from './driveApi';
import { DetailsBytes, DocumentDetails, entryFromDetails, safeName } from './readableMirror';

// Restore from the readable Drive tree (#183), the inverse of readableMirror.ts: each document's
// details.json and files, and each note's Markdown, read back into the backup snapshot. Every item is
// checked on its own with the backup parser, so a broken one is skipped and listed while the rest
// restore; the whole snapshot then goes through the same parser and apply step as a .cardholder file.

const NOTES_FOLDER = 'Notes';
const DETAILS = 'details.json';

export interface ReadableDocument {
  name: string; // the document's folder name, shown when it can't be restored
  files: DriveFile[]; // what its folder holds
}

export interface ReadableSpaceFolder {
  name: string;
  documents: ReadableDocument[];
  notes: DriveFile[]; // the .md files in its Notes folder
}

// What a scan of "Doc Keeper Backups" found: Space folders holding documents (folders with a
// details.json) or notes. Read with readReadableTree.
export interface ReadableTree {
  spaces: ReadableSpaceFolder[];
  documents: number;
  notes: number;
}

export interface ReadableRestore {
  snapshot: BackupSnapshot;
  // Names of the items that couldn't be read or didn't pass the backup parser's checks.
  skipped: { documents: string[]; notes: string[] };
}

export interface ReadDeps {
  // Draws a PDF's cover page as the front picture and thumbnail (src/images/pdf.ts renderCover).
  // Missing (a build without the PDF module): PDF documents are skipped.
  renderCover?: (pdf: PdfDocument) => Promise<FrontImage>;
  now?: () => number;
}

// Lists the readable tree under rootId; null when it holds no documents or notes.
export async function scanReadableTree(drive: DriveClient, rootId: string): Promise<ReadableTree | null> {
  const tree: ReadableTree = { spaces: [], documents: 0, notes: 0 };
  for (const spaceFolder of (await drive.list(rootId)).filter((item) => item.folder)) {
    const space: ReadableSpaceFolder = { name: spaceFolder.name, documents: [], notes: [] };
    for (const item of (await drive.list(spaceFolder.id)).filter((entry) => entry.folder)) {
      const files = await drive.list(item.id);
      if (item.name === NOTES_FOLDER) space.notes = files.filter((file) => !file.folder && file.name.endsWith('.md'));
      else if (files.some((file) => !file.folder && file.name === DETAILS)) space.documents.push({ name: item.name, files });
    }
    tree.documents += space.documents.length;
    tree.notes += space.notes.length;
    if (space.documents.length || space.notes.length) tree.spaces.push(space);
  }
  return tree.documents + tree.notes > 0 ? tree : null;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fold = (name: string) => name.normalize('NFKC').toLocaleLowerCase();

// A Space as details.json or a note's front matter stores it; null when it isn't one.
function spaceFrom(value: unknown): Space | null {
  if (!isObject(value)) return null;
  const builtIn = SPACES.find((space) => space.id === value.id);
  if (builtIn) return builtIn;
  if (!isCustomSpaceId(value.id) || typeof value.name !== 'string') return null;
  return { id: value.id, name: value.name, color: value.color } as Space;
}

// One item through the backup parser on its own: throws when it wouldn't pass in a whole snapshot.
function check(value: Record<string, unknown>) {
  return parseSnapshot({ formatVersion: 1, exportedAt: 0, cards: [], folders: [], ...value });
}

export async function readReadableTree(drive: DriveClient, tree: ReadableTree, deps: ReadDeps = {}): Promise<ReadableRestore> {
  const now = deps.now ?? Date.now;
  const cards: unknown[] = [];
  const cardIds = new Set<string>();
  const people = new Map<string, unknown>();
  const spaces = new Map<string, Space>(); // custom Spaces by id
  const notes: unknown[] = [];
  const noteIds = new Set<string>();
  const skipped: ReadableRestore['skipped'] = { documents: [], notes: [] };

  const addSpace = (space: Space): boolean => {
    if (!('color' in space)) return true;
    const known = spaces.get(space.id);
    if (known) return true;
    // Another custom Space already has this name: the parser would turn the whole snapshot away.
    if ([...spaces.values()].some((other) => sameSpaceName(other.name, space.name))) return false;
    spaces.set(space.id, space);
    return true;
  };
  const customSpaces = () => [...spaces.values()].filter((space) => 'color' in space);

  for (const folder of tree.spaces) {
    let folderSpace: Space | null = null;
    for (const document of folder.documents) {
      try {
        const { details, entry, person } = await readDocument(drive, document, deps);
        const space = spaceFrom(details.space);
        if (!space) throw new Error('No Space');
        const id = details.card.id.toLowerCase();
        if (cardIds.has(id)) throw new Error('Same document twice');
        if (person && people.has(person.id) && JSON.stringify(people.get(person.id)) !== JSON.stringify(person)) {
          throw new Error('Two people with one id');
        }
        check({ cards: [entry], people: person ? [person] : [], ...('color' in space && { spaces: [space] }) });
        if (!addSpace(space)) throw new Error('Space name taken');
        cardIds.add(id);
        if (person) people.set(person.id, person);
        cards.push(entry);
        folderSpace ??= space;
      } catch {
        skipped.documents.push(document.name);
      }
    }

    // Notes without a space line (made before it was written): the Space folder says which.
    const fallback = folderSpace ?? SPACES.find((space) => fold(safeName(space.name, FOLDER_NAME_MAX_LENGTH, space.id)) === fold(folder.name)) ??
      customSpaces().find((space) => fold(safeName(space.name, FOLDER_NAME_MAX_LENGTH, space.id)) === fold(folder.name)) ?? null;
    for (const file of folder.notes) {
      try {
        const parsed = parseNoteMarkdown(utf8.decode(await drive.download(file.id)));
        const space = parsed.space === undefined ? fallback : spaceFrom(parsed.space);
        if (parsed.space !== undefined && !space) throw new Error('No Space');
        const note = { ...parsed.note, ...(space && { spaceId: space.id }) };
        if (noteIds.has(note.id.toLowerCase())) throw new Error('Same note twice');
        check({ notes: [note], ...(space && 'color' in space && { spaces: [space] }) });
        if (space && !addSpace(space)) throw new Error('Space name taken');
        noteIds.add(note.id.toLowerCase());
        notes.push(note);
      } catch {
        skipped.notes.push(file.name.replace(/\.md$/, ''));
      }
    }
  }

  // The same checks a .cardholder file gets, on the whole snapshot.
  const custom = customSpaces();
  const snapshot = parseSnapshot({ formatVersion: 1, exportedAt: now(), cards, folders: [], people: [...people.values()], notes,
    ...(custom.length > 0 && { spaces: custom }) });
  return { snapshot, skipped };
}

async function readDocument(drive: DriveClient, document: ReadableDocument, deps: ReadDeps) {
  const fileNamed = (name: string) => document.files.find((file) => !file.folder && file.name === name);
  const details = JSON.parse(utf8.decode(await drive.download(fileNamed(DETAILS)!.id))) as DocumentDetails;
  if (!isObject(details) || details.version !== 1 || !isObject(details.card) || typeof details.card.id !== 'string' ||
      !isObject(details.images) || !isObject(details.images.front) || !isObject(details.files)) throw new Error('Not details.json');

  const read = async (role: keyof DocumentDetails['files']) => {
    const name = details.files[role];
    if (name === undefined) return undefined;
    const file = typeof name === 'string' ? fileNamed(name) : undefined;
    if (!file) throw new Error(`Missing ${role}`);
    return base64.encode(await drive.download(file.id));
  };
  const pdf = details.images.pdf ? await read('pdf') : undefined;
  if (details.images.pdf && !pdf) throw new Error('Missing PDF');
  let cover: FrontImage | null = null;
  if (pdf && details.images.pdf) {
    // The cover picture isn't in Drive: draw the cover page again.
    if (!deps.renderCover) throw new Error('No PDF rendering');
    cover = await deps.renderCover({ pdfBase64: pdf, pageCount: details.images.pdf.pageCount, coverPage: details.images.pdf.coverPage });
  }
  const front = cover?.jpegBase64 ?? await read('front');
  if (!front) throw new Error('Missing front');
  const bytes: DetailsBytes = { front, back: await read('back'), pdf, profilePhoto: await read('profilePhoto') };
  if (details.images.back && !bytes.back) throw new Error('Missing back');
  const entry = entryFromDetails(details, bytes) as { images: { front: { thumbJpegBase64: string } } };
  if (cover) entry.images.front.thumbJpegBase64 = cover.thumbJpegBase64;
  const person = isObject(details.person) ? details.person as { id: string } : null;
  return { details, entry, person };
}

// --- Notes ------------------------------------------------------------------------------------

export interface ParsedNoteMarkdown {
  note: Omit<Note, 'spaceId'>;
  space?: unknown; // the front matter's space, unchecked; absent in notes written before it was added
}

// The inverse of noteMarkdown: front matter (JSON values; a plain value someone typed in Drive is
// read as text), then "# <title>" when the note has a title, then the text. Times are ISO 8601.
// Throws when the file has no front matter. The values are checked by the backup parser.
export function parseNoteMarkdown(markdown: string): ParsedNoteMarkdown {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') throw new Error('No front matter');
  const end = lines.indexOf('---', 1);
  if (end < 0) throw new Error('Front matter not closed');
  const meta: Record<string, unknown> = {};
  for (const line of lines.slice(1, end)) {
    const match = /^([A-Za-z]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    try {
      meta[match[1]] = JSON.parse(match[2]);
    } catch {
      meta[match[1]] = match[2].trim();
    }
  }
  let rest = lines.slice(end + 1);
  if (rest[0] === '') rest = rest.slice(1);
  const title = typeof meta.title === 'string' ? meta.title : '';
  if (title.trim() && rest[0] === `# ${title.trim()}`) rest = rest.slice(rest[1] === '' ? 2 : 1);
  let body = rest.join('\n');
  if (body.endsWith('\n')) body = body.slice(0, -1);
  const time = (value: unknown) => typeof value === 'string' ? Date.parse(value) : value as number;
  const note = {
    id: meta.id as string,
    title,
    body,
    tags: meta.tags as string[],
    documentId: (meta.documentId ?? null) as string | null,
    pinned: meta.pinned as boolean,
    ...(meta.reminderAt !== undefined && { reminderAt: time(meta.reminderAt) }),
    ...(meta.draft === true && { draft: true }),
    createdAt: time(meta.createdAt),
    updatedAt: time(meta.updatedAt),
  };
  return { note, ...('space' in meta && { space: meta.space }) };
}
