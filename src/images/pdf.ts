import { requireOptionalNativeModule } from 'expo';
import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { CardImage, FrontImage, PdfDocument } from '../cards/types';
import { IMAGE_MAX_EDGE, PDF_MAX_BYTES, READ_TEXT_MAX_LENGTH } from '../config';
import { base64 } from '../crypto/bytes';
import { discardFile, makeThumbnail } from './capture';

interface RenderedPage {
  uri: string;
  pageCount: number;
  width: number;
  height: number;
}

interface CardPdfModule {
  readPageText?(uri: string, page: number, maxLength: number): Promise<string | null>;
  renderPage(uri: string, page: number, maxEdge: number): Promise<RenderedPage>;
  imagesToPdf(jpegUris: string[]): Promise<string>;
  watermarkImage?(uri: string, texts: string[]): Promise<string>;
  watermarkPdf?(uri: string, texts: string[]): Promise<string>;
  stackImages?(uris: string[], maxEdge: number): Promise<string>;
  shareFiles?(uris: string[], mimeType: string): Promise<void>;
}

// modules/card-pdf; missing in builds made before it was added, which then hide the PDF option.
const cardPdf = requireOptionalNativeModule<CardPdfModule>('CardPdf');
export const canPickPdf = cardPdf !== null;
export const canWatermark = !!cardPdf?.watermarkImage && !!cardPdf?.watermarkPdf;

// The native module writes a new cache file. The caller removes that file after sharing;
// source JPEGs and PDFs are never modified.
export function markShareImage(uri: string, texts: string[]): Promise<string> {
  if (!cardPdf?.watermarkImage) throw new Error('Watermarking is not available in this build');
  return cardPdf.watermarkImage(uri, texts);
}

export function markSharePdf(uri: string, texts: string[]): Promise<string> {
  if (!cardPdf?.watermarkPdf) throw new Error('Watermarking is not available in this build');
  return cardPdf.watermarkPdf(uri, texts);
}

export const canMergePhotos = !!cardPdf?.stackImages;

// Several files in one share sheet, in order; missing in builds made before it was added.
export const canShareFiles = !!cardPdf?.shareFiles;

// Resolves once the share sheet closes. The caller deletes the files.
export function shareFiles(uris: string[], mimeType: string): Promise<void> {
  if (!cardPdf?.shareFiles) throw new Error('Sharing several files is not available in this build');
  return cardPdf.shareFiles(uris, mimeType);
}

// JPEG files → one JPEG, top to bottom at the same width, in the cache folder. The caller deletes it.
export function stackImages(uris: string[]): Promise<string> {
  if (!cardPdf?.stackImages) throw new Error('Merging photos is not available in this build');
  return cardPdf.stackImages(uris, IMAGE_MAX_EDGE);
}

export const isPdfLocked = (e: unknown) => (e as { code?: string }).code === 'E_PDF_LOCKED';

export class PdfTooLargeError extends Error {
  constructor() {
    super('PDF is too large');
    this.name = 'PdfTooLargeError';
  }
}

function renderer(): CardPdfModule {
  if (!cardPdf) throw new Error('PDF rendering is not available in this build');
  return cardPdf;
}

// A PDF from Files, kept whole: nothing is cropped or extracted. Returns null when the user cancels.
// The picked copy is a plaintext temp file, deleted before returning.
export async function pickPdf(): Promise<PdfDocument | null> {
  renderer();
  const picked = await getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  if (picked.canceled) return null;
  const uri = picked.assets[0].uri;
  try {
    return await readPdf(uri);
  } finally {
    discardFile(uri);
  }
}

// A PDF file already on the phone (one shared to the app), kept whole. The caller deletes the file.
export async function readPdf(uri: string): Promise<PdfDocument> {
  const file = new File(uri);
  if ((file.size ?? (await file.bytes()).byteLength) > PDF_MAX_BYTES) throw new PdfTooLargeError();
  // Opened once here, so a damaged or locked PDF is turned away now rather than saved.
  const first = await renderer().renderPage(uri, 0, 16);
  discardFile(first.uri);
  return { pdfBase64: await file.base64(), pageCount: first.pageCount, coverPage: 0 };
}

const pdfDir = () => new Directory(Paths.cache, 'pdf');

// The renderer reads files, so a decrypted copy exists only while pages are drawn.
async function withTempPdf<T>(pdfBase64: string, use: (uri: string) => Promise<T>): Promise<T> {
  const dir = pdfDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
  try {
    file.create({ overwrite: true });
    await file.write(base64.decode(pdfBase64));
    return await use(file.uri);
  } finally {
    if (file.exists) file.delete();
  }
}

// One page as a JPEG; `keep` gets the file before it is deleted.
async function renderPage<T>(
  pdfUri: string,
  page: number,
  maxEdge: number,
  keep: (image: CardImage, jpegUri: string) => Promise<T>,
): Promise<T> {
  const rendered = await renderer().renderPage(pdfUri, page, maxEdge);
  try {
    const jpegBase64 = await new File(rendered.uri).base64();
    return await keep({ jpegBase64, aspect: rendered.width / rendered.height }, rendered.uri);
  } finally {
    discardFile(rendered.uri);
  }
}

// The cover page, whole and uncropped, as the card's front picture with its thumbnail.
export function renderCover(pdf: PdfDocument): Promise<FrontImage> {
  return withTempPdf(pdf.pdfBase64, (uri) =>
    renderPage(uri, pdf.coverPage, IMAGE_MAX_EDGE, async (image, jpegUri) => ({
      ...image,
      thumbJpegBase64: await makeThumbnail(jpegUri),
    })),
  );
}

// The page shown as the back of a PDF card: by default its second page (index 1).
export const PDF_BACK_PAGE = 1;

// One page, whole and uncropped, as a card picture (the back of a PDF card).
export function renderPdfPage(pdf: Pick<PdfDocument, 'pdfBase64'>, page: number): Promise<CardImage> {
  return withTempPdf(pdf.pdfBase64, (uri) => renderPage(uri, page, IMAGE_MAX_EDGE, async (image) => image));
}

// Every page in order, each handed over as soon as it is drawn so the first shows without waiting
// for the rest. Stops early once `cancelled` says so.
export function renderPages(
  pdf: Pick<PdfDocument, 'pdfBase64' | 'pageCount'>,
  maxEdge: number,
  onPage: (index: number, image: CardImage) => void | Promise<void>,
  cancelled: () => boolean = () => false,
): Promise<void> {
  return withTempPdf(pdf.pdfBase64, async (uri) => {
    for (let page = 0; page < pdf.pageCount && !cancelled(); page++) {
      const image = await renderPage(uri, page, maxEdge, async (img) => img);
      if (!cancelled()) await onPage(page, image);
    }
  });
}

// Keep at most one rendered page at a time and retain the same text allowance for each page.
export function readPdfTextPages(
  pdf: PdfDocument,
  recognize: (jpegBase64: string) => Promise<string>,
  onPage: (index: number, text: string) => Promise<void>,
  cancelled: () => boolean,
): Promise<void> {
  return withTempPdf(pdf.pdfBase64, async (uri) => {
    const native = renderer();
    for (let page = 0; page < pdf.pageCount && !cancelled(); page++) {
      const embedded = await native.readPageText?.(uri, page, READ_TEXT_MAX_LENGTH).catch(() => null);
      if (cancelled()) break;
      const text = embedded?.trim() || await renderPage(uri, page, IMAGE_MAX_EDGE,
        async (image) => cancelled() ? '' : recognize(image.jpegBase64));
      if (!cancelled()) await onPage(page, text.slice(0, READ_TEXT_MAX_LENGTH));
    }
  });
}

// JPEG files → one PDF with a page each, in the cache folder; null in builds without the PDF module.
// The caller deletes it.
export function imagesToPdf(jpegUris: string[]): Promise<string> | null {
  return cardPdf ? cardPdf.imagesToPdf(jpegUris) : null;
}
