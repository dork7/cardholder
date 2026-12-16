import { File } from 'expo-file-system';
import { ImportSelection, importType, isOversizedPdf } from './documentImport';
import { copyShared, discardShared } from './sharedFiles';
import type { SharedFile } from './sharedIn';

export async function stageSharedDocuments(
  files: readonly (SharedFile & { size?: number | null })[],
): Promise<ImportSelection> {
  const result: ImportSelection = { files: [], issues: [] };
  for (const file of files) {
    const { fileName } = file;
    const mime = importType(file.mimeType, fileName || file.path);
    if (!mime || isOversizedPdf(mime, file.size)) {
      discardShared([file.path]);
      result.issues.push({ fileName, reason: mime ? 'tooLarge' : 'unsupported' });
      continue;
    }
    let copy: SharedFile | undefined;
    try {
      [copy] = await copyShared([{ ...file, mimeType: mime }]);
      const copiedPdf = mime === 'application/pdf' ? new File(copy.path) : null;
      const size = copiedPdf ? copiedPdf.size ?? (await copiedPdf.bytes()).byteLength : null;
      if (mime === 'application/pdf' && isOversizedPdf(mime, size)) {
        discardShared([copy.path]);
        result.issues.push({ fileName, reason: 'tooLarge' });
      } else {
        result.files.push(copy);
      }
    } catch {
      if (copy) discardShared([copy.path]);
      result.issues.push({ fileName, reason: 'unreadable' });
    }
  }
  return result;
}
