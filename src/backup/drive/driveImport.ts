import { Directory, File, Paths } from 'expo-file-system';
import { discardFile } from '../../images/capture';
import { importExtension, ImportSelection, importType, isOversizedPdf } from '../../share/documentImport';
import { DriveClient, DriveError } from './driveApi';
import { connect } from './driveConnect';
import { pickDriveFiles } from './googleAuth';

// The review owns successful cache copies. The picker token is used only for this selection.
export async function selectDriveDocuments(): Promise<ImportSelection> {
  const picked = await pickDriveFiles();
  if (picked.status === 'cancelled') return { files: [], issues: [] };
  const drive = connect(async (fresh) => {
    if (fresh) throw new DriveError('auth');
    return picked.accessToken;
  });
  return stageDriveDocuments(drive, picked.fileIds);
}

export async function stageDriveDocuments(
  drive: Pick<DriveClient, 'fileInfo' | 'download'>, ids: readonly string[],
): Promise<ImportSelection> {
  const result: ImportSelection = { files: [], issues: [] };
  const dir = new Directory(Paths.cache, 'shared');
  dir.create({ intermediates: true, idempotent: true });
  for (const id of new Set(ids)) {
    let fileName: string | undefined;
    let copy: File | undefined;
    try {
      const file = await drive.fileInfo(id);
      if (!file) throw new DriveError('not-found');
      fileName = file.name;
      const mime = file.folder ? null : importType(file.mimeType ?? '', file.name);
      if (!mime || isOversizedPdf(mime, file.size)) {
        result.issues.push({ fileName, reason: mime ? 'tooLarge' : 'unsupported' });
        continue;
      }
      const bytes = await drive.download(id);
      if (isOversizedPdf(mime, bytes.byteLength)) {
        result.issues.push({ fileName, reason: 'tooLarge' });
        continue;
      }
      copy = new File(dir, `drive-${Date.now()}-${Math.random().toString(36).slice(2)}.${importExtension(mime)}`);
      copy.create();
      await copy.write(bytes);
      result.files.push({ path: copy.uri, fileName, mimeType: mime });
    } catch {
      if (copy) discardFile(copy.uri);
      result.issues.push({ fileName, reason: 'unreadable' });
    }
  }
  return result;
}
