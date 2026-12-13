import { useRouter } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useAppLocked } from '../security/AppLockGate';
import { NOTES_ENABLED } from '../config';
import { strings } from '../strings';
import { clearShared, copyShared, discardShared } from './sharedFiles';
import { setPendingBatch, setPendingNoteText, SharedFile } from './sharedIn';
import { importRefusal } from './importPolicy';

// Listens for text, photos and PDFs shared to Doc Keeper and opens a new note or document. Draws nothing.
// With the app lock up, the share waits underneath until the phone's own lock says yes.
export function ShareInReceiver() {
  const locked = useAppLocked();
  const router = useRouter();
  // The unlock prompt sends the app to the background for a moment; the share must outlast that, so
  // it is taken into `received` here and the library's own copy cleared by hand.
  const { shareIntent, resetShareIntent, error } = useShareIntent({ resetOnBackground: false });
  const [received, setReceived] = useState<{ files: SharedFile[]; text: string | null } | null>(null);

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
    const accepted: SharedFile[] = [];
    const refused: string[] = [];
    for (const file of received.files) {
      const reason = importRefusal(file);
      if (reason) {
        refused.push(strings.batchAdd.refusal[reason]);
        discardShared([file.path]);
      } else accepted.push(file);
    }
    void Promise.allSettled(accepted.map((file) => copyShared([file])))
      .then((results) => {
        const copies = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
        const valid: SharedFile[] = [];
        for (const file of copies) {
          const reason = importRefusal(file);
          if (reason) {
            refused.push(strings.batchAdd.refusal[reason]);
            discardShared([file.path]);
          } else valid.push(file);
        }
        if (!valid.length) {
          Alert.alert(refused.length ? [...new Set(refused)].join('\n') : strings.shareIn.failed);
          return;
        }
        setPendingBatch(valid, accepted.length - copies.length, [...new Set(refused)]);
        router.push('/batch-add');
      })
      .catch((e) => {
        console.warn('Opening the shared file failed', e);
        Alert.alert(strings.shareIn.failed);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [received, locked]);

  return null;
}
