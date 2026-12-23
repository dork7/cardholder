import { useRouter } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useAppLocked } from '../security/AppLockGate';
import { NOTES_ENABLED } from '../config';
import { strings } from '../strings';
import { importIssuesText } from './documentImport';
import { clearShared } from './sharedFiles';
import { setPendingBatch, setPendingNoteText, SharedFile } from './sharedIn';
import { stageSharedDocuments } from './stageSharedDocuments';

// Listens for text, photos and PDFs shared to Doc Keeper and opens a new note or file review. Draws nothing.
// With the app lock up, the share waits underneath until the phone's own lock says yes.
export function ShareInReceiver() {
  const locked = useAppLocked();
  const router = useRouter();
  // The unlock prompt sends the app to the background for a moment; the share must outlast that, so
  // it is taken into `received` here and the library's own copy cleared by hand.
  const { shareIntent, resetShareIntent, error } = useShareIntent({ resetOnBackground: false });
  const [received, setReceived] = useState<{ files: (SharedFile & { size: number | null })[]; text: string | null } | null>(null);

  useEffect(() => clearShared(), []);

  useEffect(() => {
    const files = shareIntent.files;
    const text = shareIntent.text;
    if (!files?.length && text == null) return;
    setReceived({
      files: (files ?? []).map((f) => ({ path: f.path, mimeType: f.mimeType ?? '', fileName: f.fileName, size: f.size })),
      text: text ?? null,
    });
    resetShareIntent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareIntent]);

  useEffect(() => {
    if (!error) return;
    console.warn('Receiving a share failed', error);
    Alert.alert(strings.shareIn.failed);
  }, [error]);

  useEffect(() => {
    if (!received || locked) return;
    setReceived(null);
    // File shares can carry captions too; preserve the existing document import in that case.
    if (received.files.length === 0) {
      if (NOTES_ENABLED && received.text?.trim()) {
        setPendingNoteText(received.text);
        router.push('/note/new');
      }
      return;
    }
    void stageSharedDocuments(received.files).then((selection) => {
      if (selection.files.length === 0) {
        Alert.alert(strings.shareIn.failed, importIssuesText(selection.issues));
        return;
      }
      setPendingBatch(selection);
      router.push('/batch-add');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [received, locked]);

  return null;
}
