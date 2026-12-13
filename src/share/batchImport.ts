import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import ImagePicker from 'react-native-image-crop-picker';
import { canReadText, readPhotoText } from '../analysis/readPhoto';
import { CardStore } from '../cards/cardStore';
import { Card, FrontImage, looksVertical, NewCardImages } from '../cards/types';
import { validateCardFields } from '../cards/validate';
import { IMAGE_MAX_EDGE, IMAGE_QUALITY, NAME_MAX_LENGTH } from '../config';
import { base64 } from '../crypto/bytes';
import { cropFullPhoto, discardFile, makeThumbnail } from '../images/capture';
import { canPickPdf, PDF_BACK_PAGE, readPdf, renderCover, renderPdfPage } from '../images/pdf';
import { SpaceId } from '../spaces/spaces';
import { fileKind, SharedFile } from './sharedIn';
import { copyShared } from './sharedFiles';
import { importKind, importRefusal, ImportRefusal } from './importPolicy';

export type BatchDefaults = { tags: string; personId: string | null; spaceId?: SpaceId };
export type BatchItem = BatchDefaults & {
  file: SharedFile;
  name: string;
  rotation: number;
  cropped: FrontImage | null;
};

export function batchItem(file: SharedFile, defaults: BatchDefaults): BatchItem {
  const name = (file.fileName ?? '').replace(/\.[^.]+$/, '').trim();
  return { ...defaults, file, name: [...name].slice(0, NAME_MAX_LENGTH).join(''), rotation: 0, cropped: null };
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

// Android's document picker includes the Google Drive provider. It copies the chosen files into
// our cache; the original in Drive is never edited or moved.
export async function pickDriveFiles(measurePdf: (uri: string) => Promise<number> = async (uri) => {
  const copy = new File(uri);
  return copy.size ?? (await copy.bytes()).byteLength;
}): Promise<{ files: SharedFile[]; refused: ImportRefusal[] }> {
  const result = await getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return { files: [], refused: [] };
  const files: SharedFile[] = [];
  const refused: ImportRefusal[] = [];
  for (const asset of result.assets) {
    const file = { path: asset.uri, mimeType: asset.mimeType ?? '', fileName: asset.name, size: asset.size };
    // Some Drive providers omit OpenableColumns.SIZE. The picker has already copied the file
    // locally, so measure that copy before deciding whether to offer a PDF for review.
    if (file.size == null && importKind(file) === 'pdf') {
      file.size = await measurePdf(asset.uri);
    }
    const reason = importRefusal(file);
    if (reason) {
      refused.push(reason);
      discardFile(asset.uri);
    } else files.push(file);
  }
  return { files, refused };
}

export async function pickBatchPhotos() {
  try {
    const selected = await ImagePicker.openPicker({ mediaType: 'photo', multiple: true, cropping: false, forceJpg: true });
    const results = await Promise.allSettled(selected.map((photo) => copyShared([{
      path: photo.path, mimeType: photo.mime, fileName: photo.filename,
    }])));
    const files = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
    return { files, failed: selected.length - files.length };
  } catch (e) {
    if ((e as { code?: string }).code === 'E_PICKER_CANCELLED') return { files: [], failed: 0 };
    throw e;
  }
}

async function withPhotoPath<T>(item: BatchItem, work: (uri: string) => Promise<T>) {
  if (!item.cropped) return work(item.file.path);
  const dir = new Directory(Paths.cache, 'batch-edits');
  dir.create({ intermediates: true, idempotent: true });
  const copy = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
  try {
    copy.create();
    await copy.write(base64.decode(item.cropped.jpegBase64));
    return await work(copy.uri);
  } finally {
    discardFile(copy.uri);
  }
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

export async function saveBatch(
  store: Pick<CardStore, 'create'>,
  items: readonly BatchItem[],
  onProgress: (complete: number) => void,
  readImages = batchImages,
  acceptPhoto: (image: FrontImage) => Promise<boolean> = async () => true,
) {
  const saved: Card[] = [];
  const failed = new Set<string>();
  let complete = 0;
  for (const item of items) {
    try {
      const images = await readImages(item);
      if (!images.pdf && !await acceptPhoto(images.front)) throw new Error('Photo needs review');
      const read = async (image: FrontImage | NewCardImages['back']) => canReadText && image
        ? await readPhotoText(image.jpegBase64).catch(() => '') : '';
      const [front, back] = await Promise.all([read(images.front), read(images.back)]);
      const fields = validateCardFields({
        name: item.name, tags: item.tags.split(','), personId: item.personId, spaceId: item.spaceId,
        vertical: looksVertical(images.front.aspect), readText: front || back ? { front, back } : null,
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
