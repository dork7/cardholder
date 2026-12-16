import { PDF_MAX_BYTES } from '../config';
import { strings } from '../strings';
import type { SharedFile } from './sharedIn';

const types = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
} as const;

type ImportType = keyof typeof types;

export type ImportIssue = { fileName?: string; reason: 'unsupported' | 'tooLarge' | 'unreadable' };
export type ImportSelection = { files: SharedFile[]; issues: ImportIssue[] };

export function importType(mimeType: string, name: string): ImportType | null {
  const mime = mimeType.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(types, mime)) return mime as ImportType;
  if (mime && !mime.endsWith('/*') && mime !== 'application/octet-stream') return null;
  const ext = /\.([^.]+)$/.exec(name)?.[1].toLowerCase();
  const inferred = Object.entries(types).find(([, extension]) => extension === (ext === 'jpeg' ? 'jpg' : ext));
  return (inferred?.[0] as ImportType | undefined) ?? null;
}

export const importExtension = (mime: ImportType) => types[mime];

export const isOversizedPdf = (mime: string, size?: number | null) =>
  mime === 'application/pdf' && (size ?? 0) > PDF_MAX_BYTES;

export const importIssuesText = (issues: ImportIssue[]) =>
  issues.map(({ fileName, reason }) => strings.documentImport.issue(fileName, strings.documentImport[reason])).join('\n');
