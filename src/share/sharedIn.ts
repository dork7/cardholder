import type { ImportSelection } from './documentImport';

// Content shared to Doc Keeper from another app: photos or a PDF become a document;
// plain text from the share sheet or Android's selection menu becomes a note.

export interface SharedFile {
  path: string;
  mimeType: string;
  fileName?: string;
}

export type SharedIn = { kind: 'photos'; paths: string[] } | { kind: 'pdf'; path: string };

const isPdf = (f: SharedFile) => f.mimeType === 'application/pdf' || /\.pdf$/i.test(f.fileName ?? f.path);
const isImage = (f: SharedFile) => f.mimeType.startsWith('image/');
export const fileKind = (file: SharedFile) => isPdf(file) ? 'pdf' :
  isImage(file) || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(file.fileName ?? file.path) ? 'photo' : null;

// Handed to the editor when the user pairs two photos, or to review when files are shared.
let pending: SharedIn | null = null;
let pendingBatch: ImportSelection | null = null;

export function setPendingShared(shared: NonNullable<typeof pending>): void {
  pending = shared;
}

export function takePendingShared(): typeof pending {
  const shared = pending;
  pending = null;
  return shared;
}

export function setPendingBatch(selection: ImportSelection): void {
  pendingBatch = selection;
}

export function takePendingBatch(): typeof pendingBatch {
  const batch = pendingBatch;
  pendingBatch = null;
  return batch;
}

// Shared text stays in memory until the new note editor takes it; never put it in a route URL.
let pendingNoteText: string | null = null;

export function setPendingNoteText(text: string): void {
  pendingNoteText = text;
}

export function takePendingNoteText(): string | null {
  const text = pendingNoteText;
  pendingNoteText = null;
  return text;
}
