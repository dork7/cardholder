import { SharedFile } from './sharedIn';
import { PDF_MAX_BYTES } from '../config';

export const MAX_IMPORT_PDF_BYTES = PDF_MAX_BYTES;

export type ImportRefusal = 'unsupported' | 'pdf-too-large';

// File providers do not always supply a MIME type. The extension is a fallback for that case.
export function importKind(file: SharedFile): 'pdf' | 'photo' | null {
  const extension = /\.([^.]+)$/.exec(file.fileName ?? file.path)?.[1]?.toLowerCase();
  const genericMime = !file.mimeType || file.mimeType === 'application/octet-stream' || file.mimeType === '*/*';
  if (file.mimeType === 'application/pdf' || (genericMime && extension === 'pdf')) return 'pdf';
  if (['image/jpeg', 'image/png', 'image/heic', 'image/heif'].includes(file.mimeType) ||
      (genericMime && ['jpg', 'jpeg', 'png', 'heic', 'heif'].includes(extension ?? ''))) return 'photo';
  return null;
}

export function importRefusal(file: SharedFile): ImportRefusal | null {
  const kind = importKind(file);
  if (!kind) return 'unsupported';
  if (kind === 'pdf' && file.size != null && file.size > MAX_IMPORT_PDF_BYTES) return 'pdf-too-large';
  return null;
}
