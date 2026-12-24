import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import ImagePicker from 'react-native-image-crop-picker';
import { canReadText } from '../analysis/readPhoto';
import { analyzeImage } from '../analysis/analyze';
import { documentKey } from '../analysis/documentKey';
import { CardAnalysis } from '../analysis/types';
import { CardStore } from '../cards/cardStore';
import { Card, FrontImage, looksVertical, NewCardImages } from '../cards/types';
import { validateCardFields } from '../cards/validate';
import { IMAGE_MAX_EDGE, IMAGE_QUALITY, NAME_MAX_LENGTH } from '../config';
import { base64 } from '../crypto/bytes';
import { cropFullPhoto, discardFile, makeThumbnail } from '../images/capture';
import { canPickPdf, PDF_BACK_PAGE, readPdf, renderCover, renderPdfPage, stackImages } from '../images/pdf';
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
};

export function batchItem(file: SharedFile, defaults: BatchDefaults, imported = false): BatchItem {
  const name = (file.fileName ?? '').replace(/\.[^.]+$/, '').trim();
  return { ...defaults, file, name: [...name].slice(0, NAME_MAX_LENGTH).join(''), rotation: 0, cropped: null, ...(imported && { imported }) };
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
    // Android can supply a Unix timestamp instead of a title. Keep the extension for
    // the cache copy above, but leave Document name blank for these library photos.
    for (const file of files) {
      if (/^\d{10}(?:\d{3})?(?:\.[^.]+)?$/.test(file.fileName ?? '')) delete file.fileName;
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
  return {
    file: { path, mimeType: 'image/jpeg' }, name: first.name || second.name, tags,
    personId: first.personId ?? second.personId, spaceId: first.spaceId, rotation: 0, cropped: null,
    ...(paymentNumber && { paymentNumber }),
  };
}

export async function saveBatch(
  store: Pick<CardStore, 'create'>,
  items: readonly BatchItem[],
  onProgress: (complete: number) => void,
  readImages = batchImages,
  acceptPhoto: (image: FrontImage) => Promise<boolean> = async () => true,
  confirmNumber: (number: string) => Promise<boolean> = async () => false,
) {
  const saved: Card[] = [];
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
      const fields = validateCardFields({
        name: item.name, tags: item.tags.split(','), personId: item.personId, spaceId: batchSpaceId,
        vertical: looksVertical(images.front.aspect),
        ...(number && { paymentCard: { number }, documentKey: documentKey(`PAN:${number}`) }),
        readText: !number && (front.text || back.text) ? { front: front.text ?? '', back: back.text ?? '' } : null,
      });
      if (!fields.ok) throw new Error('Invalid document fields');
      saved.push(await store.create(fields.value, images));
      discardFile(item.file.path);
    } catch {
      failed.add(item.file.path);
    }
    onProgress(++complete);
  }
  return { saved, failed, attempted: complete };
}
