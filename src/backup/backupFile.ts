import { CustomSpace, isCustomSpaceId, isSpaceColor, sameSpaceName, spaceFor, spaceName, SPACES, storedSpaceId } from '../spaces/spaces';
import { isBlankNote, Note } from '../notes/noteStore';
import { ImportEntry } from '../cards/cardStore';
import { Card, CardImage, Folder, Person, looksVertical, PdfDocument } from '../cards/types';
import { validateCardFields } from '../cards/validate';
import { normalizeTags } from '../cards/tags';
import { personName } from '../people/names';
import { profileFromBackup } from '../profiles/profile';
import { FOLDER_NAME_MAX_LENGTH, MAX_TAGS, PBKDF2_ITERATIONS, TAG_MAX_LENGTH } from '../config';
import { createAead } from '../crypto/aead';
import { concat, utf8 } from '../crypto/bytes';
import { engine } from '../crypto/engine';

export type BackupCard = ImportEntry;

export interface BackupSnapshot {
  formatVersion: 1;
  exportedAt: number;
  cards: BackupCard[];
  notes?: Note[]; // absent in older backups; decoded as an empty collection
  folders: Folder[]; // absent from backups made before folders; read as none
  people?: Person[]; // absent from backups made before family profiles
  spaces?: CustomSpace[]; // absent from backups made before custom Spaces
  savedTags?: string[]; // standalone tags created in Manage Tags
}

export type BackupErrorCode = 'not-a-backup' | 'unsupported-version' | 'wrong-passphrase-or-damaged' | 'invalid-contents';

export class BackupError extends Error {
  constructor(public readonly code: BackupErrorCode) {
    super(code);
    this.name = 'BackupError';
  }
}

const MAGIC = utf8.encode('CHBK');
const FORMAT_VERSION = 1;
const SALT_LENGTH = 16;
const HEADER_LENGTH = MAGIC.length + 1 + 4 + SALT_LENGTH;
const MIN_ITERATIONS = 1_000;
const MAX_ITERATIONS = 10_000_000;

function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    engine.pbkdf2(passphrase.normalize('NFC'), salt, iterations, 32, 'sha256', (err, key) => {
      if (err || !key) reject(err ?? new Error('PBKDF2 failed'));
      else resolve(new Uint8Array(key));
    });
  });
}

export async function encodeBackup(
  snapshot: BackupSnapshot,
  passphrase: string,
  { iterations = PBKDF2_ITERATIONS }: { iterations?: number } = {},
): Promise<Uint8Array> {
  const salt = new Uint8Array(engine.randomBytes(SALT_LENGTH));
  const key = await deriveKey(passphrase, salt, iterations);
  const header = new Uint8Array(HEADER_LENGTH);
  header.set(MAGIC, 0);
  header[4] = FORMAT_VERSION;
  new DataView(header.buffer).setUint32(5, iterations);
  header.set(salt, 9);
  return concat(header, createAead(key).seal(utf8.encode(JSON.stringify(snapshot))));
}

// Whether the bytes start like a Doc Keeper backup. Checked before asking for the passphrase.
export const looksLikeBackup = (bytes: Uint8Array) => bytes.length >= HEADER_LENGTH && MAGIC.every((b, i) => bytes[i] === b);

export async function decodeBackup(bytes: Uint8Array, passphrase: string): Promise<BackupSnapshot> {
  if (!looksLikeBackup(bytes)) throw new BackupError('not-a-backup');
  if (bytes[4] !== FORMAT_VERSION) throw new BackupError('unsupported-version');
  const iterations = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(5);
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) throw new BackupError('not-a-backup');

  const key = await deriveKey(passphrase, bytes.subarray(9, HEADER_LENGTH), iterations);
  let json: string;
  try {
    json = utf8.decode(createAead(key).open(bytes.subarray(HEADER_LENGTH)));
  } catch {
    throw new BackupError('wrong-passphrase-or-damaged');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new BackupError('invalid-contents');
  }
  return parseSnapshot(parsed);
}

// --- Validation of untrusted contents ---------------------------------------------------------

// Card ids become blob file names, so only allow characters that can't form a path.
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function invalid(): never {
  throw new BackupError('invalid-contents');
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPositive = (v: unknown): v is number => isNumber(v) && v > 0;
const isBase64 = (v: unknown): v is string => typeof v === 'string' && BASE64_PATTERN.test(v);

function parseImage(v: unknown): CardImage {
  if (!isObject(v) || !isBase64(v.jpegBase64) || !isPositive(v.aspect)) invalid();
  return { jpegBase64: v.jpegBase64, aspect: v.aspect };
}

const isPdf = (b64: string) => b64.startsWith('JVBERi0'); // base64 of "%PDF-"

// Absent from backups made before PDF cards; read as none.
function parsePdf(v: unknown): PdfDocument | null {
  if (v === undefined || v === null) return null;
  if (!isObject(v) || !isBase64(v.pdfBase64) || !isPdf(v.pdfBase64)) invalid();
  const { pageCount, coverPage } = v;
  if (!Number.isInteger(pageCount) || (pageCount as number) < 1) invalid();
  if (!Number.isInteger(coverPage) || (coverPage as number) < 0 || (coverPage as number) >= (pageCount as number)) invalid();
  return { pdfBase64: v.pdfBase64, pageCount: pageCount as number, coverPage: coverPage as number };
}

function parseFolder(v: unknown, seen: Set<string>): Folder {
  if (!isObject(v) || typeof v.id !== 'string' || !ID_PATTERN.test(v.id) || !isNumber(v.createdAt)) invalid();
  if (typeof v.name !== 'string') invalid();
  const name = v.name.trim();
  if (name === '' || [...name].length > FOLDER_NAME_MAX_LENGTH) invalid();
  const idFold = v.id.toLowerCase();
  if (seen.has(idFold)) invalid();
  seen.add(idFold);
  return { id: v.id, name, createdAt: v.createdAt };
}

function parsePerson(v: unknown, seen: Set<string>): Person {
  if (!isObject(v) || typeof v.id !== 'string' || !ID_PATTERN.test(v.id) || !isNumber(v.createdAt)) invalid();
  const name = personName(v.name);
  if (!name || seen.has(v.id.toLowerCase())) invalid();
  seen.add(v.id.toLowerCase());
  return { id: v.id, name, createdAt: v.createdAt };
}

function parseEntry(entry: unknown, seen: Set<string>): BackupCard {
  if (!isObject(entry) || !isObject(entry.card) || !isObject(entry.images)) invalid();
  const c = entry.card;
  const imgs = entry.images;

  if (typeof c.id !== 'string' || !ID_PATTERN.test(c.id)) invalid();
  const idFold = c.id.toLowerCase();
  if (seen.has(idFold)) invalid();
  seen.add(idFold);

  // A legacy category and a migrated folder can each add a tag beyond the usual limit.
  const fields = validateCardFields(c, { maxTags: MAX_TAGS + 2, maxTagLength: FOLDER_NAME_MAX_LENGTH });
  if (!fields.ok) invalid();
  if (typeof c.pinned !== 'boolean' || !isNumber(c.position) || !isNumber(c.createdAt) || !isNumber(c.updatedAt)) invalid();
  if (!isPositive(c.frontAspect)) invalid();

  const front = parseImage(imgs.front);
  const thumb = isObject(imgs.front) ? imgs.front.thumbJpegBase64 : undefined;
  if (!isBase64(thumb)) invalid();
  const back = imgs.back === null ? null : parseImage(imgs.back);
  if (c.hasBack !== (back !== null)) invalid();
  if (back ? !isPositive(c.backAspect) : c.backAspect !== null) invalid();
  const pdf = parsePdf(imgs.pdf);
  const profile = profileFromBackup(c.profile);
  // Older backups have no photo. A damaged optional photo is dropped with the profile details
  // while its drawn front remains a usable ordinary document.
  const photoValid = imgs.profilePhoto === undefined || imgs.profilePhoto === null ||
    (isObject(imgs.profilePhoto) && isBase64(imgs.profilePhoto.jpegBase64) && imgs.profilePhoto.aspect === 1);

  const card: Card = {
    ...fields.value,
    ...(profile && photoValid && { profile }),
    // Backups made before the setting: as the card's picture looks.
    vertical: typeof c.vertical === 'boolean' ? c.vertical : looksVertical(c.frontAspect as number),
    id: c.id,
    pinned: c.pinned,
    position: c.position,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    hasBack: back !== null,
    frontAspect: c.frontAspect,
    backAspect: back ? (c.backAspect as number) : null,
    pdf: pdf ? { pageCount: pdf.pageCount, coverPage: pdf.coverPage } : null,
  };
  return { card, images: { front: { ...front, thumbJpegBase64: thumb }, back, ...(pdf && { pdf }),
    ...(profile && photoValid && isObject(imgs.profilePhoto) ? { profilePhoto: parseImage(imgs.profilePhoto) } : {}) } };
}

function parseNote(value: unknown, seen: Set<string>): Note {
  if (!isObject(value) || typeof value.id !== 'string' || !ID_PATTERN.test(value.id) ||
      typeof value.title !== 'string' || typeof value.body !== 'string' ||
      typeof value.pinned !== 'boolean' || !isNumber(value.createdAt) || !isNumber(value.updatedAt)) invalid();
  if (value.reminderAt !== undefined && (typeof value.reminderAt !== 'number' || !Number.isSafeInteger(value.reminderAt) || value.reminderAt <= 0 || value.reminderAt > 8.64e15)) invalid();
  if (value.tags !== undefined && (!Array.isArray(value.tags) || value.tags.some((tag: unknown) => typeof tag !== 'string'))) invalid();
  const tags = normalizeTags(Array.isArray(value.tags) ? value.tags : []);
  if (tags.length > MAX_TAGS || tags.some((tag) => [...tag].length > TAG_MAX_LENGTH)) invalid();
  if (value.documentId !== undefined && value.documentId !== null && (typeof value.documentId !== 'string' || !ID_PATTERN.test(value.documentId))) invalid();
  const note: Note = { ...(value.reminderAt !== undefined && { reminderAt: value.reminderAt as number }), id: value.id, title: value.title, body: value.body, pinned: value.pinned,
    ...(value.draft === true && { draft: true }),
    ...(value.spaceId !== undefined && { spaceId: storedSpaceId(value.spaceId) }),
    tags, documentId: typeof value.documentId === 'string' ? value.documentId : null,
    createdAt: value.createdAt, updatedAt: value.updatedAt };
  if (isBlankNote(note) || seen.has(note.id.toLowerCase())) invalid();
  seen.add(note.id.toLowerCase());
  return note;
}

export function parseSnapshot(value: unknown): BackupSnapshot {
  if (!isObject(value) || value.formatVersion !== 1 || !isNumber(value.exportedAt) || !Array.isArray(value.cards)) {
    invalid();
  }
  if (value.notes !== undefined && !Array.isArray(value.notes)) invalid();
  const seenNotes = new Set<string>();
  const notes = (value.notes ?? []).map((note) => parseNote(note, seenNotes));
  if (value.folders !== undefined && !Array.isArray(value.folders)) invalid();
  const seenFolders = new Set<string>();
  const folders = (value.folders ?? []).map((f) => parseFolder(f, seenFolders));
  if (value.people !== undefined && !Array.isArray(value.people)) invalid();
  const seenPeople = new Set<string>();
  const people = (value.people ?? []).map((p) => parsePerson(p, seenPeople));
  if (value.spaces !== undefined && !Array.isArray(value.spaces)) invalid();
  const spaces: CustomSpace[] = [];
  for (const space of value.spaces ?? []) {
    if (!isObject(space) || !isCustomSpaceId(space.id) || !isSpaceColor(space.color)) invalid();
    const name = spaceName(space.name);
    if (!name || SPACES.some((item) => sameSpaceName(item.name, name)) ||
        spaces.some((item) => item.id === space.id || sameSpaceName(item.name, name))) invalid();
    spaces.push({ id: space.id, name, color: space.color });
  }
  if (value.savedTags !== undefined && (!Array.isArray(value.savedTags) ||
      value.savedTags.some((tag: unknown) => typeof tag !== 'string'))) invalid();
  const savedTags = normalizeTags(value.savedTags ?? []);
  if (savedTags.some((tag) => [...tag].length > TAG_MAX_LENGTH)) invalid();
  const folderIds = new Set(folders.map((f) => f.id));
  const personIds = new Set(people.map((p) => p.id));
  const seen = new Set<string>();
  const profiledPeople = new Set<string>();
  const cards = value.cards.map((entry) => {
    const parsed = parseEntry(entry, seen);
    if (parsed.card.spaceId !== undefined) parsed.card.spaceId = spaceFor(parsed.card.spaceId, spaces).id;
    // A card pointing at a folder the file doesn't hold is kept, outside any folder.
    if (parsed.card.folderId !== null && !folderIds.has(parsed.card.folderId)) parsed.card.folderId = null;
    if (parsed.card.personId !== null && !personIds.has(parsed.card.personId)) parsed.card.personId = null;
    if (parsed.card.profile) {
      const owner = parsed.card.personId;
      if (!owner || profiledPeople.has(owner)) delete parsed.card.profile;
      else profiledPeople.add(owner);
    }
    return parsed;
  });
  const cardIds = new Set(cards.map((entry) => entry.card.id));
  for (const note of notes) {
    if (note.documentId && !cardIds.has(note.documentId)) note.documentId = null;
    if (note.spaceId !== undefined) note.spaceId = spaceFor(note.spaceId, spaces).id;
  }
  return { formatVersion: 1, exportedAt: value.exportedAt, cards, folders, people, notes,
    ...(spaces.length > 0 && { spaces }), ...(savedTags.length > 0 && { savedTags }) };
}
