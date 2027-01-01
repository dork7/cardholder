import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import ImagePicker from 'react-native-image-crop-picker';
import { canReadText } from '../analysis/readPhoto';
import { analyzeImage } from '../analysis/analyze';
import { documentKey } from '../analysis/documentKey';
import { CardAnalysis } from '../analysis/types';
import { suggestedTag } from '../analysis/documentType';
import { findDuplicate } from '../cards/duplicates';
import { CardStore } from '../cards/cardStore';
import { Card, FrontImage, looksVertical, NewCardImages } from '../cards/types';
import { normalizeTags } from '../cards/tags';
import { validateCardFields } from '../cards/validate';
import { IMAGE_MAX_EDGE, IMAGE_QUALITY, NAME_MAX_LENGTH } from '../config';
import { base64 } from '../crypto/bytes';
import { cropFullPhoto, discardFile, makeThumbnail } from '../images/capture';
import { canPickPdf, imagesToPdf, PDF_BACK_PAGE, readPdf, renderCover, renderPdfPage, stackImages } from '../images/pdf';
import { SpaceId } from '../spaces/spaces';
import { fileKind, SharedFile } from './sharedIn';
import { copyShared } from './sharedFiles';

export type BatchDefaults = { tags: string; personId: string | null; spaceId?: SpaceId };
export type BatchItem = BatchDefaults & {
  file: SharedFile;
  name: string;
  rotation: number;
  cropped: FrontImage | null;
  imported?: boolean;
  // Found on a photo before it was merged; the merged picture may be too small to show it.
  paymentNumber?: string;
  // `name` holds what was read off the photo, not something the user typed.
  nameSuggested?: boolean;
  // The user typed in Document name. Nothing read off the photo replaces it, even a blank.
  nameEdited?: boolean;
  expiresOn?: string | null;
  expirySuggested?: boolean;
  tagsSuggested?: boolean;
  tagsEdited?: boolean;
  reviewed?: boolean;
  documentKey?: string;
  readName?: string;
  decision?: { id: string; action: 'back' | 'keep' };
};

const clampName = (name: string) => [...name.trim()].slice(0, NAME_MAX_LENGTH).join('');

export function batchItem(file: SharedFile, defaults: BatchDefaults, imported = false): BatchItem {
  const name = (file.fileName ?? '').replace(/\.[^.]+$/, '');
  return { ...defaults, file, name: clampName(name), rotation: 0, cropped: null, ...(imported && { imported }) };
}

// On Android the photo picker copies each photo into its cache as `<System.currentTimeMillis()>.<ext>`
// and reports that copy's name, not the photo's. Such a name is 13 digits that read as the moment
// of picking. Any other name, including other numbers, is the photo's own and is kept.
const PICKED_WITHIN_MS = 24 * 60 * 60 * 1000;
export function isPickerCopyName(fileName: string | undefined, now = Date.now()): boolean {
  const match = /^(\d{13})\.[a-z0-9]+$/i.exec(fileName ?? '');
  if (!match) return false;
  const picked = Number(match[1]);
  return picked > now - PICKED_WITHIN_MS && picked <= now + 60_000;
}

// The single-photo editor's rule: a name read off the photo fills a blank Document name the user
// has not touched, and never replaces anything they typed.
export function applyNameSuggestion(item: BatchItem, suggestion: string | undefined): BatchItem {
  const name = clampName(suggestion ?? '');
  if (!name || item.name || item.nameEdited) return item;
  return { ...item, name, nameSuggested: true };
}

export async function pickBatchFiles(multiple: boolean): Promise<SharedFile[]> {
  const result = await getDocumentAsync({
    type: canPickPdf ? ['image/*', 'application/pdf'] : 'image/*', multiple, copyToCacheDirectory: true,
  });
  if (result.canceled) return [];
  return result.assets.flatMap((asset) => {
    const file = { path: asset.uri, mimeType: asset.mimeType ?? '', fileName: asset.name };
    if (fileKind(file)) return [file];
    discardFile(asset.uri);
    return [];
  });
}

export async function pickBatchPhotos() {
  try {
    const selected = await ImagePicker.openPicker({ mediaType: 'photo', multiple: true, cropping: false, forceJpg: true });
    const results = await Promise.allSettled(selected.map((photo) => copyShared([{
      path: photo.path, mimeType: photo.mime, fileName: photo.filename,
    }])));
    const files = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
    // The cache copy above kept the extension. A picker copy's name is not the photo's, so
    // Document name starts blank and is suggested from the photo's text (reviewPhoto).
    const now = Date.now();
    for (const file of files) {
      if (isPickerCopyName(file.fileName, now)) delete file.fileName;
    }
    return { files, failed: selected.length - files.length };
  } catch (e) {
    if ((e as { code?: string }).code === 'E_PICKER_CANCELLED') return { files: [], failed: 0 };
    throw e;
  }
}

// `work` gets a plaintext copy of the picture, deleted when it is done.
async function withCopy<T>(jpegBase64: string, work: (uri: string) => Promise<T>): Promise<T> {
  // Emptied at launch by clearShared, in case the app is closed part-way.
  const dir = new Directory(Paths.cache, 'shared');
  dir.create({ intermediates: true, idempotent: true });
  const copy = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
  try {
    copy.create();
    await copy.write(base64.decode(jpegBase64));
    return await work(copy.uri);
  } finally {
    discardFile(copy.uri);
  }
}

function withPhotoPath<T>(item: BatchItem, work: (uri: string) => Promise<T>): Promise<T> {
  return item.cropped ? withCopy(item.cropped.jpegBase64, work) : work(item.file.path);
}

export async function cropBatchPhoto(item: BatchItem): Promise<FrontImage | null> {
  const rotated = item.rotation ? await batchPhoto(item) : item.cropped;
  return withPhotoPath({ ...item, cropped: rotated }, cropFullPhoto);
}

async function batchPhoto(item: BatchItem): Promise<FrontImage> {
  if (item.cropped && !item.rotation) return item.cropped;
  return withPhotoPath(item, async (uri) => {
    const first = await ImageManipulator.manipulate(uri).rotate(item.rotation).renderAsync();
    const { width, height } = first;
    let resized: typeof first | undefined;
    try {
      if (Math.max(width, height) > IMAGE_MAX_EDGE) {
        resized = await ImageManipulator.manipulate(first)
          .resize(width >= height ? { width: IMAGE_MAX_EDGE } : { height: IMAGE_MAX_EDGE }).renderAsync();
      }
      const output = await (resized ?? first).saveAsync({ base64: true, compress: IMAGE_QUALITY, format: SaveFormat.JPEG });
      try {
        if (!output.base64) throw new Error('Photo could not be read');
        return { jpegBase64: output.base64, aspect: output.width / output.height, thumbJpegBase64: await makeThumbnail(output.uri) };
      } finally {
        discardFile(output.uri);
      }
    } finally {
      resized?.release();
      first.release();
    }
  });
}

export async function batchImages(item: BatchItem): Promise<NewCardImages> {
  if (fileKind(item.file) !== 'pdf') return { front: await batchPhoto(item), back: null };
  const pdf = await readPdf(item.file.path);
  const front = await renderCover(pdf);
  const back = pdf.pageCount > PDF_BACK_PAGE ? await renderPdfPage(pdf, PDF_BACK_PAGE) : null;
  return { front, back, pdf };
}

const readImage = async (image: { jpegBase64: string } | null): Promise<CardAnalysis> =>
  canReadText && image ? await analyzeImage(image.jpegBase64).catch(() => ({})) : {};

const suggestedName = (analyses: readonly CardAnalysis[]) =>
  analyses.some(({ paymentCard }) => paymentCard) ? undefined : analyses.map(({ name }) => name?.value).find(Boolean);

// Read one photo at a time. Only the suggestions and matching key stay in review.
export async function reviewPhoto(item: BatchItem): Promise<CardAnalysis> {
  if (!canReadText || fileKind(item.file) !== 'photo') return {};
  try {
    return await readImage(await batchPhoto(item));
  } catch {
    return {};
  }
}

export function applyReview(item: BatchItem, analysis: CardAnalysis, known: readonly string[]): BatchItem {
  const number = item.paymentNumber ?? analysis.paymentCard?.number.value;
  const name = number ? undefined : analysis.name?.value;
  const tags = !number && !item.tagsEdited && !item.tags ? suggestedTag(analysis, known)?.value : undefined;
  const expiry = !number && item.expiresOn === undefined ? analysis.expiresOn?.value : undefined;
  return {
    ...applyNameSuggestion(item, name), reviewed: true, readName: name,
    documentKey: number ? documentKey(`PAN:${number}`) : analysis.documentKey,
    ...(number && { paymentNumber: number }),
    ...(tags && { tags: tags.join(', '), tagsSuggested: true }),
    ...(expiry && { expiresOn: expiry, expirySuggested: true }),
  };
}

const sideName = (name: string) => name.replace(/\s*(?:[-–—:]\s*|\s+)(?:front|back)\s*$/i, '').trim().toLowerCase();

export function batchMatch(item: BatchItem, cards: readonly Card[]) {
  const name = item.nameEdited ? item.name : item.readName || item.name;
  const key = item.documentKey ?? null;
  const match = findDuplicate({ name: item.name, tags: normalizeTags(item.tags.split(',')), documentKey: key }, cards);
  if (match || !name || item.paymentNumber) return match;
  // A side label or different tag on the reverse should not hide a potential front.
  return cards.find((card) => !!card.name && sideName(card.name) === sideName(name)) ?? null;
}

export function canAttachBack(item: BatchItem, card: Card) {
  return fileKind(item.file) === 'photo' && !item.paymentNumber && !card.paymentCard && !card.profile &&
    !card.hasBack && !card.pdf && !card.readText?.sensitive;
}

// A photo could not be read, so nobody knows whether it shows a payment number.
export class PhotoUnreadError extends Error {
  constructor() {
    super('Photo could not be read before merging');
    this.name = 'PhotoUnreadError';
  }
}

async function readBeforeMerge(image: FrontImage): Promise<CardAnalysis> {
  if (!canReadText) return {};
  try {
    return await analyzeImage(image.jpegBase64);
  } catch {
    throw new PhotoUnreadError();
  }
}

// Fails unless the file is a picture that opens, because the originals are deleted next.
async function checkPicture(path: string): Promise<void> {
  try {
    (await ImageManipulator.manipulate(path).renderAsync()).release();
  } catch (e) {
    discardFile(path);
    throw e;
  }
}

// Keep the temporary JPEGs alive until the native writer has consumed every page.
// Validate the result before the review releases any source files.
export async function mergeBatchPdf(items: readonly BatchItem[]): Promise<BatchItem> {
  if (items.length < 2 || items.some((item) => fileKind(item.file) !== 'photo')) throw new Error('Expected photos');
  const pages: string[] = [];
  let paymentNumber: string | undefined;
  async function writePage(index: number): Promise<string> {
    if (index === items.length) {
      const path = await imagesToPdf(pages);
      if (!path) throw new Error('PDF writer unavailable');
      return path;
    }
    const item = items[index];
    const image = await batchPhoto(item);
    const analysis = await readBeforeMerge(image);
    paymentNumber ??= item.paymentNumber ?? analysis.paymentCard?.number.value;
    return withCopy(image.jpegBase64, (uri) => {
      pages.push(uri);
      return writePage(index + 1);
    });
  }
  const path = await writePage(0);
  try {
    if ((await readPdf(path)).pageCount !== items.length) throw new Error('Incomplete PDF');
  } catch (error) {
    discardFile(path);
    throw error;
  }
  const named = items.find((item) => item.name) ?? items[0];
  return {
    ...named, file: { path, mimeType: 'application/pdf' }, rotation: 0, cropped: null, paymentNumber,
    tags: normalizeTags(items.flatMap((item) => item.tags.split(','))).join(', '),
    spaceId: items[0].spaceId, personId: items.find((item) => item.personId)?.personId ?? null,
  };
}

// Two photos → one, the first on top, with the crops and turns made in the review. The caller
// deletes the original files. Both are read first, at full size: a number too small to read once
// merged would otherwise be saved without asking, and the text around it indexed.
export async function mergeBatchPhotos(first: BatchItem, second: BatchItem): Promise<BatchItem> {
  const top = await batchPhoto(first);
  const bottom = await batchPhoto(second);
  const read = await Promise.all([readBeforeMerge(top), readBeforeMerge(bottom)]);
  const path = await withCopy(top.jpegBase64, (a) => withCopy(bottom.jpegBase64, (b) => stackImages([a, b])));
  await checkPicture(path);
  const paymentNumber = first.paymentNumber ?? second.paymentNumber
    ?? read.find(({ paymentCard }) => paymentCard)?.paymentCard?.number.value;
  const seen = new Set<string>();
  const tags = `${first.tags},${second.tags}`.split(',').map((tag) => tag.trim()).filter((tag) => {
    const key = tag.toLowerCase();
    return !!tag && !seen.has(key) && seen.add(key);
  }).join(', ');
  // A name either photo has wins; otherwise the name read off them, unless the user cleared one.
  const named = [first, second].find((item) => item.name);
  const cleared = !named && (first.nameEdited || second.nameEdited);
  const readName = named || cleared || paymentNumber ? '' : clampName(suggestedName(read) ?? '');
  return {
    expiresOn: first.expiresOn !== undefined ? first.expiresOn : second.expiresOn,
    file: { path, mimeType: 'image/jpeg' }, name: named?.name ?? readName, tags,
    personId: first.personId ?? second.personId, spaceId: first.spaceId, rotation: 0, cropped: null,
    ...(paymentNumber && { paymentNumber }),
    ...((named ? named.nameEdited : cleared) && { nameEdited: true }),
    ...((named ? named.nameSuggested : !!readName) && { nameSuggested: true }),
  };
}

export async function saveBatch(
  store: Pick<CardStore, 'create' | 'list' | 'update' | 'isCurrent'>,
  items: readonly BatchItem[],
  onProgress: (complete: number) => void,
  readImages = batchImages,
  acceptPhoto: (image: FrontImage) => Promise<boolean> = async () => true,
  confirmNumber: (number: string) => Promise<boolean> = async () => false,
) {
  const saved: Card[] = [];
  const library = await store.list();
  const conflicts = new Map<string, Card>();
  const failed = new Set<string>();
  let complete = 0;
  // Space is a batch choice. Individual names and tags can differ, but every saved
  // document from this selection belongs to the same Space, including after retries.
  const batchSpaceId = items[0]?.spaceId;
  for (const item of items) {
    try {
      const images = await readImages(item);
      if (!images.pdf && !await acceptPhoto(images.front)) throw new Error('Photo needs review');
      const [front, back] = await Promise.all([readImage(images.front), readImage(images.back)]);
      const number = item.paymentNumber ?? (front.paymentCard ?? back.paymentCard)?.number.value;
      if (number && !await confirmNumber(number)) throw new Error('Payment number not confirmed');
      // Saved before the suggestion arrived: use what was read now, as the review would have shown.
      const name = item.name || (item.nameEdited || number ? '' : clampName(suggestedName([front, back]) ?? ''));
      const reviewed = item.reviewed ? item : applyReview({ ...item, paymentNumber: number }, front, []);
      const candidate = {
        ...reviewed, name, paymentNumber: number,
        documentKey: number ? documentKey(`PAN:${number}`) : front.documentKey ?? back.documentKey ?? item.documentKey,
      };
      const fields = validateCardFields({
        name, expiresOn: reviewed.expiresOn, documentKey: candidate.documentKey, tags: reviewed.tags.split(','), personId: item.personId, spaceId: batchSpaceId,
        vertical: looksVertical(images.front.aspect),
        ...(number && { paymentCard: { number } }),
        readText: !number && (front.text || back.text) ? { front: front.text ?? '', back: back.text ?? '' } : null,
      });
      if (!fields.ok) throw new Error('Invalid document fields');
      const match = batchMatch(candidate, library);
      if (match && item.decision?.id !== match.id) {
        conflicts.set(item.file.path, match);
        throw new Error('Review duplicate');
      }
      if (item.decision?.action === 'back') {
        if (!match || number || !canAttachBack(item, match) || !await store.isCurrent(match)) {
          throw new Error('Front changed');
        }
        const updated = await store.update(match.id, {
          ...match, documentKey: match.documentKey ?? fields.value.documentKey,
          readText: { front: match.readText?.front ?? '', back: fields.value.readText?.front ?? '' },
        }, { back: images.front });
        library[library.indexOf(match)] = updated;
        saved.push(updated);
      } else {
        const created = await store.create(fields.value, images);
        library.push(created);
        saved.push(created);
      }
      discardFile(item.file.path);
    } catch {
      failed.add(item.file.path);
    }
    onProgress(++complete);
  }
  return { saved, failed, conflicts, attempted: complete };
}
