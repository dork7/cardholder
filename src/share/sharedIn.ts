// Content shared to Doc Keeper from another app: photos or a PDF become a document;
// plain text from the share sheet or Android's selection menu becomes a note.

export interface SharedFile {
  path: string;
  mimeType: string;
  fileName?: string;
  size?: number | null;
}

export type SharedIn = { kind: 'photos'; paths: string[] } | { kind: 'pdf'; path: string } | { kind: 'batch'; files: SharedFile[] };

const isPdf = (f: SharedFile) => f.mimeType === 'application/pdf' || /\.pdf$/i.test(f.fileName ?? f.path);
const isImage = (f: SharedFile) => f.mimeType.startsWith('image/');
export const fileKind = (file: SharedFile) => isPdf(file) ? 'pdf' :
  isImage(file) || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(file.fileName ?? file.path) ? 'photo' : null;

// A single file opens the document editor. A multi-file share goes through review, which can also
// hand two photos to the existing front-and-back workflow.
export function planShared(files: readonly SharedFile[]): SharedIn | null {
  const supported = files.filter((file) => fileKind(file) !== null);
  if (supported.length === 0) return null;
  if (files.length > 1) return { kind: 'batch', files: supported };
  return fileKind(supported[0]) === 'pdf' ? { kind: 'pdf', path: supported[0].path } : { kind: 'photos', paths: [supported[0].path] };
}

// Handed from the receiver to the New document screen it opens, which takes it once.
let pending: Exclude<SharedIn, { kind: 'batch' }> | null = null;
let pendingBatch: { files: SharedFile[]; failed: number; refused: string[] } | null = null;

export function setPendingShared(shared: NonNullable<typeof pending>): void {
  pending = shared;
}

export function takePendingShared(): typeof pending {
  const shared = pending;
  pending = null;
  return shared;
}

export function setPendingBatch(files: SharedFile[], failed: number, refused: string[] = []): void {
  pendingBatch = { files, failed, refused };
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
